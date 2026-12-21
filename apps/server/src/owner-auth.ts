import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { getConnInfo } from '@hono/node-server/conninfo';
import { ulidSchema } from '@sproutscout/shared';
import { and, eq, isNull, lte, notInArray } from 'drizzle-orm';
import type { Context, Hono } from 'hono';

import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { ServerConfig } from './config.js';
import type { Database } from './database.js';
import { isSecureRequest } from './request-security.js';
import { households, sessions, settings, users, pushSubscriptions } from './schema.js';

const dayMs = 86_400_000;
const sessionDays = 90;
const sessionCookie = 'sproutscout_session';
const attemptsWindowMs = 15 * 60_000;
const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(128),
});
const profileSchema = z.object({
  name: z.string().trim().min(1).max(120),
  units: z.enum(['imperial', 'metric']),
  theme: z.enum(['dark', 'light']),
});
const registrationSchema = credentials.extend({
  password: z.string().min(12).max(128),
  householdId: ulidSchema,
  profile: profileSchema,
});
const joinSchema = credentials
  .extend({
    password: registrationSchema.shape.password,
    inviteCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-HJKMNP-Z2-9]{8}$/),
    displayName: profileSchema.shape.name,
  })
  .strict();
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function freshInvite(db: Database) {
  for (;;) {
    const code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('');
    if (
      !db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.inviteCode, code))
        .get()
    )
      return code;
  }
}

// Older sessions reference UUIDs. Represent the same 128 bits in task IDs.
export function memberId(id: string) {
  if (ulidSchema.safeParse(id).success) return id;
  let value = BigInt('0x' + id.replaceAll('-', ''));
  let result = '';
  for (let i = 0; i < 26; i++) {
    result = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[Number(value & 31n)]! + result;
    value >>= 5n;
  }
  return result;
}
export function membersOf(database: Database, householdId: string) {
  return database
    .select({ id: users.id, displayName: users.displayName, role: users.role })
    .from(users)
    .where(and(eq(users.householdId, householdId), isNull(users.deletedAt)))
    .all()
    .map((user) => ({ ...user, id: memberId(user.id) }));
}
const defaultSalt = randomBytes(16);
const jsonType = (context: Context) =>
  context.req.header('content-type')?.split(';')[0]?.trim() === 'application/json';
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

function passwordKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

function connectionAddress(context: Context, trustProxy: boolean): string | undefined {
  if (trustProxy) {
    const forwarded = context.req.header('x-forwarded-for')?.split(',').at(-1)?.trim();
    if (forwarded) return forwarded;
  }
  try {
    return getConnInfo(context).remote.address;
  } catch {
    return undefined;
  }
}

function isLocalAddress(address: string): boolean {
  const value = address.toLowerCase().replace(/^::ffff:/, '');
  return /^(::1$|f[cd][\da-f]{2}:|fe[89ab][\da-f]:|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(
    value,
  );
}

function attemptLimiter() {
  const buckets = new Map<string, { count: number; expiresAt: number }>();
  let nextCleanup = 0;
  return (keys: string[]) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [key, bucket] of buckets) {
        if (bucket.expiresAt <= now) buckets.delete(key);
      }
      nextCleanup = now + attemptsWindowMs;
    }
    const entries = keys.map((key) => {
      const existing = buckets.get(key);
      return existing && existing.expiresAt > now
        ? existing
        : { count: 0, expiresAt: now + attemptsWindowMs };
    });
    if (entries.some((entry) => entry.count >= 10)) return false;
    for (const [index, key] of keys.entries()) {
      const entry = entries[index]!;
      entry.count += 1;
      buckets.set(key, entry);
    }
    return true;
  };
}

export function protectPrivateRoute(context: Context, config: ServerConfig): Response | undefined {
  context.header('Cache-Control', 'no-store');
  const origin = context.req.header('origin');
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(context.req.method);
  const expected = new URL(context.req.url);
  if (isSecureRequest(context.req.raw, config.TRUST_PROXY)) expected.protocol = 'https:';
  if (
    context.req.header('sec-fetch-site') === 'cross-site' ||
    ((write || origin !== undefined) && origin !== expected.origin)
  ) {
    return context.json({ error: 'Request origin is not allowed.' }, 403);
  }
  return undefined;
}

export function addOwnerAuth(app: Hono, database: Database, config: ServerConfig) {
  const allowAttempt = attemptLimiter();
  const profileKey = (householdId: string) => `sync-profile:${householdId}`;
  const cookieOptions = (context: Context) => ({
    httpOnly: true,
    sameSite: 'Lax' as const,
    secure: isSecureRequest(context.req.raw, config.TRUST_PROXY),
    path: '/',
  });
  const applySessionCookie = (context: Context, token: string) =>
    setCookie(context, sessionCookie, token, {
      ...cookieOptions(context),
      maxAge: sessionDays * 86_400,
    });

  function account(householdId: string, userId: string) {
    const profile = database
      .select({ profile: settings.value })
      .from(settings)
      .where(eq(settings.key, profileKey(householdId)))
      .get();
    const members = membersOf(database, householdId);
    const id = memberId(userId);
    const member = members.find((m) => m.id === id)!;
    return {
      householdId,
      profile: { ...profileSchema.parse(profile?.profile), name: member.displayName },
      userId: id,
      members,
    };
  }

  function startSession(context: Context, userId: string) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    const timestamp = new Date(now).toISOString();
    database.transaction((transaction) => {
      transaction.delete(sessions).where(lte(sessions.expiresAt, timestamp)).run();
      transaction
        .delete(pushSubscriptions)
        .where(
          notInArray(pushSubscriptions.id, transaction.select({ id: sessions.id }).from(sessions)),
        )
        .run();
      transaction
        .insert(sessions)
        .values({
          id: randomUUID(),
          userId,
          tokenHash: tokenHash(token),
          createdAt: timestamp,
          lastSeenAt: timestamp,
          expiresAt: new Date(now + sessionDays * dayMs).toISOString(),
        })
        .run();
    });
    applySessionCookie(context, token);
  }

  function authenticate(context: Context, renew = true) {
    const token = getCookie(context, sessionCookie);
    if (!token || !/^[A-Za-z\d_-]{43}$/.test(token)) return undefined;
    const authenticated = database
      .select({
        session: sessions,
        role: users.role,
        userId: users.id,
        householdId: users.householdId,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .innerJoin(households, eq(households.id, users.householdId))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash(token)),
          isNull(users.deletedAt),
          isNull(households.deletedAt),
        ),
      )
      .get();
    const now = Date.now();
    if (!authenticated || Date.parse(authenticated.session.expiresAt) <= now) return undefined;
    if (renew && Date.parse(authenticated.session.lastSeenAt) <= now - dayMs) {
      database
        .update(sessions)
        .set({
          lastSeenAt: new Date(now).toISOString(),
          expiresAt: new Date(now + sessionDays * dayMs).toISOString(),
        })
        .where(eq(sessions.id, authenticated.session.id))
        .run();
      applySessionCookie(context, token);
    }
    return authenticated;
  }

  for (const path of [
    '/api/auth/*',
    '/api/household/*',
    '/api/push/*',
    '/api/calendar/*',
    '/api/me',
    '/api/sync/*',
    '/api/photos/*',
  ]) {
    app.use(path, async (context, next) => protectPrivateRoute(context, config) ?? (await next()));
  }
  function rejectWrongType(context: Context) {
    return context.json({ error: 'Expected JSON.' }, 415);
  }

  app.post('/api/auth/register', async (context) => {
    const address = connectionAddress(context, config.TRUST_PROXY);
    if (address && !isLocalAddress(address))
      return context.json({ error: 'Create the owner account from the local network.' }, 403);
    if (!jsonType(context)) return rejectWrongType(context);
    const body = z
      .union([joinSchema, registrationSchema.strict()])
      .safeParse(await context.req.json().catch(() => null));
    if (!body.success) return context.json({ error: 'Invalid account details.' }, 400);
    if (
      !('inviteCode' in body.data) &&
      database.select({ id: users.id }).from(users).limit(1).get()
    )
      return context.json({ error: 'An account already exists.' }, 409);
    if (!allowAttempt([`register:${address ?? 'unknown'}`]))
      return context.json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    const { email, password } = body.data;
    const join = 'inviteCode' in body.data ? body.data : null;
    const owner = 'householdId' in body.data ? body.data : null;
    const salt = randomBytes(16);
    const key = await passwordKey(password, salt);
    const passwordHash = `${salt.toString('hex')}:${key.toString('hex')}`;
    const now = new Date().toISOString();
    const userId = memberId(randomUUID());
    const householdId = database.transaction(
      (tx) => {
        if (tx.select({ id: users.id }).from(users).where(eq(users.email, email)).get())
          return null;
        let id: string;
        if (join) {
          const home = tx
            .select({ id: households.id })
            .from(households)
            .where(and(eq(households.inviteCode, join.inviteCode), isNull(households.deletedAt)))
            .get();
          if (!home) return null;
          id = home.id;
        } else if (owner) {
          if (tx.select({ id: users.id }).from(users).limit(1).get()) return null;
          id = owner.householdId;
          const inserted = tx
            .insert(households)
            .values({
              id,
              name: owner.profile.name,
              inviteCode: freshInvite(database),
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing()
            .run();
          if (!inserted.changes) return null;
          tx.insert(settings)
            .values({ key: profileKey(id), value: owner.profile, updatedAt: now })
            .run();
        } else return null;
        tx.insert(users)
          .values({
            id: userId,
            householdId: id,
            email,
            displayName: join?.displayName ?? owner!.profile.name,
            passwordHash,
            role: join ? 'member' : 'owner',
            calendarToken: randomBytes(32).toString('base64url'),
            createdAt: now,
            updatedAt: now,
          })
          .run();
        return id;
      },
      { behavior: 'immediate' },
    );
    if (!householdId)
      return context.json(
        { error: 'Check your invitation and account details.' },
        join ? 403 : 409,
      );
    startSession(context, userId);
    return context.json(account(householdId, userId));
  });

  app.get('/api/household/members', (context) => {
    const auth = authenticate(context);
    if (!auth) return context.json({ error: 'Sign in required.' }, 401);
    const members = membersOf(database, auth.householdId);
    if (auth.role !== 'owner') return context.json({ members });
    const code = database
      .select({ code: households.inviteCode })
      .from(households)
      .where(eq(households.id, auth.householdId))
      .get()!.code;
    return context.json({ members, inviteCode: code.length === 8 ? code : null });
  });
  app.post('/api/household/invite/rotate', (context) => {
    const auth = authenticate(context);
    if (!auth) return context.json({ error: 'Sign in required.' }, 401);
    if (auth.role !== 'owner') return context.json({ error: 'Owner access required.' }, 403);
    const inviteCode = freshInvite(database);
    database
      .update(households)
      .set({ inviteCode, updatedAt: new Date().toISOString() })
      .where(eq(households.id, auth.householdId))
      .run();
    return context.json({ inviteCode });
  });

  app.post('/api/auth/login', async (context) => {
    if (!jsonType(context)) return rejectWrongType(context);
    const body = credentials.safeParse(await context.req.json().catch(() => null));
    if (!body.success) return context.json({ error: 'Invalid email or password.' }, 401);
    const { email, password } = body.data;
    const ip = connectionAddress(context, config.TRUST_PROXY) ?? 'unknown';
    if (!allowAttempt([`ip:${ip}`, `email:${email}`]))
      return context.json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    const user = database
      .select()
      .from(users)
      .innerJoin(households, eq(households.id, users.householdId))
      .where(and(eq(users.email, email), isNull(users.deletedAt), isNull(households.deletedAt)))
      .get()?.users;
    const stored = /^([\da-f]{32}):([\da-f]{128})$/.exec(user?.passwordHash ?? '');
    const computed = await passwordKey(
      password,
      stored ? Buffer.from(stored[1]!, 'hex') : defaultSalt,
    );
    if (!user || !stored || !timingSafeEqual(computed, Buffer.from(stored[2]!, 'hex')))
      return context.json({ error: 'Invalid email or password.' }, 401);
    const result = account(user.householdId, user.id);
    startSession(context, user.id);
    return context.json(result);
  });

  app.post('/api/auth/logout', (context) => {
    const authenticated = authenticate(context, false);
    if (!authenticated) return context.json({ error: 'Sign in required.' }, 401);
    database.transaction((tx) => {
      tx.delete(pushSubscriptions).where(eq(pushSubscriptions.id, authenticated.session.id)).run();
      tx.delete(sessions).where(eq(sessions.id, authenticated.session.id)).run();
    });
    deleteCookie(context, sessionCookie, cookieOptions(context));
    return context.body(null, 204);
  });

  app.get('/api/me', (context) => {
    const authenticated = authenticate(context);
    return authenticated
      ? context.json(account(authenticated.householdId, authenticated.userId))
      : context.json({ error: 'Sign in required.' }, 401);
  });
  return authenticate;
}
