import type { Database } from './database.js';
import { ECDH } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { generateVAPIDKeys, sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';
import type { addOwnerAuth } from './owner-auth.js';
import { pushSubscriptions, settings } from './schema.js';

const preferencesSchema = z
  .object({
    morning: z.boolean(),
    morningTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    frost: z.boolean(),
    thresholdF: z.number().min(-40).max(65),
    location: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
      })
      .transform(({ latitude, longitude }) => ({
        latitude: Number(latitude.toFixed(2)),
        longitude: Number(longitude.toFixed(2)),
      }))
      .nullable(),
  })
  .refine((preferences) => !preferences.frost || preferences.location !== null);

export type Preferences = z.infer<typeof preferencesSchema>;
type Subscription = typeof pushSubscriptions.$inferSelect;
const defaultPreferences: Preferences = {
  morning: false,
  morningTime: '08:00',
  frost: false,
  thresholdF: 32,
  location: null,
};
const vapidSettingKey = 'push:vapid';
const preferenceKey = (userId: string) => 'push:preferences:' + userId;
const vapidSubject = 'https://github.com/tacheride/SproutScout2';

// Match provider origins and their subscription routes before persisting or sending.
const providerEndpoints = [
  /^https:\/\/fcm\.googleapis\.com\/fcm\/send\/[\w:-]+$/,
  /^https:\/\/updates\.push\.services\.mozilla\.com\/wpush\/v[12]\/[\w-]+$/,
  /^https:\/\/[a-z\d-]+\.push\.apple\.com\/[\w-]+$/,
  /^https:\/\/wns2-[a-z\d]+\.notify\.windows\.com\/w\/\?token=(?:[\w+/.=-]|%[\da-fA-F]{2})+$/,
];
const endpointSchema = z
  .string()
  .max(2048)
  .refine(
    (value) =>
      !/\s/.test(value) &&
      providerEndpoints.some((providerEndpoint) => providerEndpoint.test(value)),
  );

function keySchema(bytes: number) {
  return z
    .string()
    .max(Math.ceil(bytes / 3) * 4)
    .regex(/^[\w-]+=*$/)
    .transform((value) => value.replace(/=+$/, ''))
    .refine((value) => {
      const decoded = Buffer.from(value, 'base64url');
      return decoded.length === bytes && decoded.toString('base64url') === value;
    });
}

const publicKeySchema = keySchema(65).refine((key) => {
  const point = Buffer.from(key, 'base64url');
  if (point[0] !== 4) return false;
  try {
    ECDH.convertKey(point, 'prime256v1');
    return true;
  } catch {
    return false;
  }
});
const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: publicKeySchema, auth: keySchema(16) }),
});
const unsubscribeSchema = z.object({ endpoint: endpointSchema });
const vapidSchema = z.object({ publicKey: publicKeySchema, privateKey: keySchema(32) });
const jsonLimit = bodyLimit({
  maxSize: 4096,
  onError: (context) => context.json({ error: 'Request is too large.' }, 413),
});
const unauthorized = (context: Context) => context.json({ error: 'Sign in required.' }, 401);

function readSetting(database: Database, key: string) {
  return database
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .get();
}

function getVapidKeys(database: Database) {
  const stored = readSetting(database, vapidSettingKey);
  if (stored) return vapidSchema.parse(stored.value);

  database
    .insert(settings)
    .values({
      key: vapidSettingKey,
      value: generateVAPIDKeys(),
      updatedAt: new Date().toISOString(),
    })
    .onConflictDoNothing()
    .run();
  return vapidSchema.parse(readSetting(database, vapidSettingKey)?.value);
}

export function readPreferences(database: Database, userId: string): Preferences {
  const saved = preferencesSchema.safeParse(readSetting(database, preferenceKey(userId))?.value);
  return saved.success ? saved.data : { ...defaultPreferences };
}

function sessionSubscription(userId: string, sessionId: string) {
  return and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.id, sessionId));
}

export function addPush(
  app: Hono,
  database: Database,
  authenticate: ReturnType<typeof addOwnerAuth>,
  weatherEnabled: boolean,
) {
  const { publicKey } = getVapidKeys(database);
  const response = (context: Context, userId: string, sessionId: string) => {
    const endpoints = database
      .select({ endpoint: pushSubscriptions.endpoint })
      .from(pushSubscriptions)
      .where(sessionSubscription(userId, sessionId))
      .all()
      .map(({ endpoint }) => endpoint);
    context.header('Cache-Control', 'no-store');
    return context.json({
      publicKey,
      weatherEnabled,
      preferences: readPreferences(database, userId),
      endpoints,
    });
  };

  app.get('/api/push/settings', (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    return response(context, account.userId, account.session.id);
  });

  app.put('/api/push/settings', jsonLimit, async (context) => {
    const body: unknown = await context.req.json().catch(() => null);
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const preferences = preferencesSchema.safeParse(body);
    if (!preferences.success) return context.json({ error: 'Invalid notification settings.' }, 400);
    const updated = {
      value: {
        ...preferences.data,
        location: preferences.data.frost ? preferences.data.location : null,
      },
      updatedAt: new Date().toISOString(),
    };
    database
      .insert(settings)
      .values({ key: preferenceKey(account.userId), ...updated })
      .onConflictDoUpdate({ target: settings.key, set: updated })
      .run();
    return response(context, account.userId, account.session.id);
  });

  app.post('/api/push/subscribe', jsonLimit, async (context) => {
    const body: unknown = await context.req.json().catch(() => null);
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const subscription = subscriptionSchema.safeParse(body);
    if (!subscription.success) return context.json({ error: 'Invalid push subscription.' }, 400);
    const { endpoint, keys } = subscription.data;
    const saved = database.transaction(
      (tx) => {
        const previous = tx
          .select()
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.endpoint, endpoint))
          .get();
        if (previous && previous.userId !== account.userId) return false;
        tx.delete(pushSubscriptions)
          .where(sessionSubscription(account.userId, account.session.id))
          .run();
        if (previous && previous.id !== account.session.id) {
          tx.delete(pushSubscriptions).where(eq(pushSubscriptions.id, previous.id)).run();
        }
        tx.insert(pushSubscriptions)
          .values({
            id: account.session.id,
            userId: account.userId,
            endpoint,
            ...keys,
            createdAt: previous?.createdAt ?? new Date().toISOString(),
          })
          .run();
        return true;
      },
      { behavior: 'immediate' },
    );
    if (!saved) return context.json({ error: 'This browser is already subscribed.' }, 409);
    return context.body(null, 204);
  });

  app.delete('/api/push/subscribe', jsonLimit, async (context) => {
    const body: unknown = await context.req.json().catch(() => null);
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const subscription = unsubscribeSchema.safeParse(body);
    if (!subscription.success) return context.json({ error: 'Invalid push subscription.' }, 400);
    database
      .delete(pushSubscriptions)
      .where(
        and(
          sessionSubscription(account.userId, account.session.id),
          eq(pushSubscriptions.endpoint, subscription.data.endpoint),
        ),
      )
      .run();
    return context.body(null, 204);
  });
}

export async function sendPush(
  database: Database,
  subscription: Subscription,
  payload: { title: string; body: string; tag: string },
): Promise<void> {
  const { id, userId, endpoint, p256dh, auth } = subscription;
  const match = and(
    sessionSubscription(userId, id),
    eq(pushSubscriptions.endpoint, endpoint),
    eq(pushSubscriptions.p256dh, p256dh),
    eq(pushSubscriptions.auth, auth),
  );
  if (!database.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(match).get()) {
    return;
  }
  if (!endpointSchema.safeParse(endpoint).success) throw new Error('Invalid push endpoint.');

  try {
    // The library uses a single HTTPS request and treats redirects as failures.
    await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(payload), {
      vapidDetails: { subject: vapidSubject, ...getVapidKeys(database) },
      timeout: 5000,
      TTL: 6 * 3600,
    });
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : undefined;
    if (status === 404 || status === 410) {
      database.delete(pushSubscriptions).where(match).run();
      return;
    }
    // eslint-disable-next-line preserve-caught-error -- Transport errors can contain the endpoint and provider response headers.
    throw new Error(status ? `Push delivery failed (HTTP ${status}).` : 'Push delivery failed.');
  }
}
