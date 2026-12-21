import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stableRecordId } from '@sproutscout/core/recurrence';
import type { Op } from '@sproutscout/shared';
import fc from 'fast-check';
import sharp from 'sharp';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';

const householdId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const gardenId = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const photoId = '01ARZ3NDEKTSV4RRFFQ69G5FAX';
const gardenId2 = '01ARZ3NDEKTSV4RRFFQ69G5FAY';
const areaId = '01ARZ3NDEKTSV4RRFFQ69G5FAZ';
const timestamp = '2026-04-01T12:00:00.000Z';
const credentials = { email: 'garden@example.test', password: 'the garden password' };
const profile = { name: 'Gardener', units: 'imperial', theme: 'light' };
const registration = { ...credentials, householdId, profile };
const origin = 'http://localhost';
const cleanups: Array<() => Promise<void>> = [];

async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'sproutscout-sync-'));
  const config = loadConfig({ DATA_DIR: dataDir, WEB_DIST_DIR: dataDir, TRUST_PROXY: 'true' });
  const { client, database } = openDatabase(config);
  cleanups.push(async () => {
    client.close();
    await rm(dataDir, { recursive: true, force: true });
  });
  const app = createApp(config, pino({ level: 'silent' }), database);
  const post = (path: string, data: object, cookie = '', headers: HeadersInit = {}) =>
    app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, cookie, ...headers },
      body: JSON.stringify(data),
    });
  async function register() {
    const response = await post('/api/auth/register', registration);
    expect(response.status).toBe(200);
    return sessionCookie(response);
  }
  return { app, client, post, register, config, database };
}

function sessionCookie(response: Response) {
  return response.headers.get('set-cookie')!.split(';')[0]!;
}

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

function operation(
  ordinal: number,
  wall: number,
  patch: Record<string, unknown>,
  overrides: { kind?: Op['kind']; table?: Op['table']; rowId?: string; deviceId?: string } = {},
) {
  const deviceId = overrides.deviceId ?? 'device-a';
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G${ordinal.toString().padStart(4, '0')}`,
    deviceId,
    hlc: `${wall.toString().padStart(13, '0')}:000000:${deviceId}`,
    table: 'gardens',
    rowId: gardenId,
    kind: 'patch',
    patch: { id: overrides.rowId ?? gardenId, updatedAt: timestamp, ...patch },
    ...overrides,
  };
}

const garden = {
  householdId,
  name: 'Garden',
  latitude: null,
  longitude: null,
  timezone: 'America/New_York',
  hardinessZone: null,
  lastSpringFrost: null,
  firstFallFrost: null,
  frostAlertThresholdC: 1,
  createdAt: timestamp,
};

describe('owner auth', () => {
  it('restricts initial setup, uses secure cookies for HTTPS, and revokes logged-out sessions', async () => {
    const { app, client, post, register } = await setup();
    expect((await app.request('/api/me')).status).toBe(401);
    expect(
      (await post('/api/auth/register', registration, '', { origin: 'https://other.test' })).status,
    ).toBe(403);
    expect(
      (await post('/api/auth/register', registration, '', { 'x-forwarded-for': '203.0.113.4' }))
        .status,
    ).toBe(403);
    const cookie = await register();
    expect((await post('/api/auth/register', registration)).status).toBe(409);
    expect(
      (await app.request('/api/me', { headers: { cookie } })).headers.get('cache-control'),
    ).toBe('no-store');
    expect(await (await app.request('/api/me', { headers: { cookie } })).json()).toMatchObject({
      householdId,
      profile,
    });
    const stored = client.prepare('SELECT token_hash FROM sessions').get();
    expect(stored).toMatchObject({ token_hash: /^[a-f\d]{64}$/ });
    expect(JSON.stringify(stored)).not.toContain(cookie.split('=')[1]);
    expect(
      (await post('/api/auth/login', { ...credentials, password: 'incorrect password' })).status,
    ).toBe(401);
    const https = await post('/api/auth/login', credentials, '', {
      origin: 'https://localhost',
      'x-forwarded-proto': 'https',
    });
    expect(https.status).toBe(200);
    expect(https.headers.get('set-cookie')).toMatch(/HttpOnly.*Secure.*SameSite=Lax/i);
    expect((await post('/api/auth/logout', {}, cookie)).status).toBe(204);
    expect((await app.request('/api/me', { headers: { cookie } })).status).toBe(401);
    client.prepare("UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z'").run();
    expect(
      (await app.request('/api/me', { headers: { cookie: sessionCookie(https) } })).status,
    ).toBe(401);
  });

  it('requires a matching origin before private writes and leaves the session intact on rejection', async () => {
    const { app, register } = await setup();
    const cookie = await register();
    for (const path of [
      '/api/auth/register',
      '/api/auth/login',
      '/api/auth/logout',
      '/api/household/invite/rotate',
      '/api/calendar/rotate',
      '/api/sync/push',
      '/api/photos/' + photoId,
    ]) {
      for (const headers of [
        { cookie },
        { cookie, origin: 'null' },
        { cookie, origin: 'http://other.test' },
      ]) {
        const response = await app.request(path, {
          method: path.startsWith('/api/photos/') ? 'PUT' : 'POST',
          headers,
        });
        expect(response.status).toBe(403);
      }
    }
    expect((await app.request('/api/me', { headers: { cookie } })).status).toBe(200);
  });

  it('renews active sessions once a day and only clears the cookie on logout', async () => {
    const { app, client, register, post } = await setup();
    const cookie = await register();
    const ageSession = () =>
      client
        .prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ?')
        .run(
          new Date(Date.now() - 2 * 86400000).toISOString(),
          new Date(Date.now() + 86400000).toISOString(),
        );
    ageSession();
    const before = Date.now();
    const response = await app.request('/api/me', { headers: { cookie } });
    expect(sessionCookie(response)).toBe(cookie);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=7776000');
    const row = client.prepare('SELECT expires_at FROM sessions').get() as { expires_at: string };
    expect(Date.parse(row.expires_at)).toBeGreaterThanOrEqual(before + 90 * 86400000);
    expect((await app.request('/api/me', { headers: { cookie } })).headers.has('set-cookie')).toBe(
      false,
    );
    ageSession();
    const logout = await post('/api/auth/logout', {}, cookie);
    expect(logout.headers.getSetCookie()).toEqual([expect.stringContaining('Max-Age=0')]);
    expect((await app.request('/api/me', { headers: { cookie } })).status).toBe(401);
  });

  it('limits password attempts by normalized email and source address', async () => {
    const { post } = await setup();
    for (const host of Array.from({ length: 10 }, (_unused, n) => `192.168.2.${n + 1}`)) {
      const attempt = await post(
        '/api/auth/login',
        { ...credentials, email: credentials.email.toUpperCase() },
        '',
        { 'x-forwarded-for': host },
      );
      expect(attempt.status).toBe(401);
    }
    expect(
      (await post('/api/auth/login', credentials, '', { 'x-forwarded-for': '192.168.2.40' }))
        .status,
    ).toBe(429);
    for (const n of Array.from({ length: 10 }, (_unused, n) => n)) {
      const attempt = await post(
        '/api/auth/login',
        { ...credentials, email: `garden${n}@example.test` },
        '',
        { 'x-forwarded-for': '192.168.2.41' },
      );
      expect(attempt.status).toBe(401);
    }
    expect(
      (await post('/api/auth/login', credentials, '', { 'x-forwarded-for': '192.168.2.41' }))
        .status,
    ).toBe(429);
  });
});

describe('garden synchronization', () => {
  it('applies field clocks, preserves tombstones, and returns a paginated idempotent log', async () => {
    const { app, client, post, register } = await setup();
    const cookie = await register();
    const create = operation(1, 10, garden, { kind: 'put' });
    const newer = operation(2, 30, { name: 'New name' });
    const older = operation(3, 20, { name: 'Old name', longitude: 13 }, { deviceId: 'device-b' });
    const deleteOp = operation(4, 40, { deletedAt: timestamp }, { kind: 'delete' });
    const whileDeleted = operation(5, 50, { latitude: 17 });
    const resurrect = operation(6, 60, { deletedAt: null });
    async function push(ops: Array<typeof create>) {
      const response = await post('/api/sync/push', { deviceId: ops[0]!.deviceId, ops }, cookie);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ accepted: ops.map(({ id }) => id), rejected: [] });
    }
    expect((await app.request('/api/sync/pull')).status).toBe(401);
    await push([create, newer]);
    await push([older]);
    await push([deleteOp, whileDeleted]);
    const readRow = () =>
      JSON.parse(
        (client.prepare('SELECT data FROM sync_rows').get() as { data: string }).data,
      ) as unknown;
    expect(readRow()).toMatchObject({
      name: 'New name',
      longitude: 13,
      latitude: 17,
      deletedAt: timestamp,
    });
    await push([resurrect]);
    await push([create]);
    expect(readRow()).toMatchObject({ deletedAt: null });
    const first = await app.request('/api/sync/pull?cursor=0&limit=3', { headers: { cookie } });
    expect(await first.json()).toEqual({
      ops: [create, newer, older],
      nextCursor: 3,
      hasMore: true,
    });
    const last = await app.request('/api/sync/pull?cursor=3&limit=3', { headers: { cookie } });
    expect(await last.json()).toEqual({
      ops: [deleteOp, whileDeleted, resurrect],
      nextCursor: 6,
      hasMore: false,
    });
  });

  it('pages snapshots by last change, retaining tombstones and edits between pages', async () => {
    const { app, post, register } = await setup();
    const cookie = await register();
    const push = async (ops: ReturnType<typeof operation>[]) => {
      const response = await post('/api/sync/push', { deviceId: 'device-a', ops }, cookie);
      expect(await response.json()).toMatchObject({ rejected: [] });
    };
    await push([
      operation(1, 1, garden, { kind: 'put' }),
      operation(2, 2, garden, { kind: 'put', rowId: gardenId2 }),
    ]);
    const get = async (cursor: number) =>
      (
        await app.request('/api/sync/pull?view=rows&limit=1&cursor=' + cursor, {
          headers: { cookie },
        })
      ).json();
    expect(await get(0)).toMatchObject({
      rows: [{ rowId: gardenId }],
      nextCursor: 1,
      hasMore: true,
    });
    await push([operation(3, 3, { deletedAt: timestamp }, { kind: 'delete' })]);
    expect(await get(1)).toMatchObject({
      rows: [{ rowId: gardenId2 }],
      nextCursor: 2,
      hasMore: true,
    });
    expect(await get(2)).toMatchObject({
      rows: [{ rowId: gardenId, data: { deletedAt: timestamp } }],
      nextCursor: 3,
      hasMore: false,
    });
    expect(await get(3)).toEqual({ rows: [], nextCursor: 3, hasMore: false });
  });

  it('streams only committed household cursors and stops on revocation', async () => {
    const { app, post, register } = await setup();
    const path = '/api/sync/stream';
    expect((await app.request(path)).status).toBe(401);
    const cookie = await register();
    const response = await app.request(path, { headers: { cookie } });
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    const frame = async () => (await reader.read()).value;
    const push = (op: ReturnType<typeof operation>) =>
      post('/api/sync/push', { deviceId: op.deviceId, ops: [op] }, cookie);
    try {
      expect(await frame()).toBe('data: {"cursor":0}\n\n');
      const create = operation(1, 10, garden, { kind: 'put' });
      await push(create);
      expect(await frame()).toBe('data: {"cursor":1}\n\n');
      await push(create);
      await push(operation(2, 20, { name: 'New name' }));
      expect(await frame()).toBe('data: {"cursor":2}\n\n');
      const other = sessionCookie(await post('/api/auth/login', credentials));
      await post('/api/auth/logout', {}, cookie);
      await post(
        '/api/sync/push',
        { deviceId: 'device-a', ops: [operation(3, 30, { name: 'Private' })] },
        other,
      );
      expect((await reader.read()).done).toBe(true);
    } finally {
      await reader.cancel();
    }
  });
  it('resumes through 5,000 operations without gaps or duplicates', async () => {
    const { app, register, post } = await setup();
    const cookie = await register();
    const changes = Array.from({ length: 5000 }, (_, i) =>
      i === 0
        ? operation(1, 1, garden, { kind: 'put' })
        : operation(i + 1, i + 1, { name: 'Garden ' + i }),
    );
    for (let offset = 0; offset < changes.length; offset += 500) {
      const ops = changes.slice(offset, offset + 500);
      const pushed = await post('/api/sync/push', { deviceId: 'device-a', ops }, cookie);
      expect(await pushed.json()).toEqual({ accepted: ops.map((op) => op.id), rejected: [] });
    }
    let cursor = 0;
    for (let page = 0; page < 10; page++) {
      const result = await app.request('/api/sync/pull?cursor=' + cursor, { headers: { cookie } });
      const data = (await result.json()) as { ops: Op[]; nextCursor: number; hasMore: boolean };
      expect(data.ops).toEqual(changes.slice(page * 500, (page + 1) * 500));
      expect(data.hasMore).toBe(page < 9);
      expect(data.nextCursor).toBeGreaterThan(cursor);
      cursor = data.nextCursor;
    }
    const snapshot = await app.request('/api/sync/pull?view=rows&limit=100', {
      headers: { cookie },
    });
    expect(await snapshot.json()).toMatchObject({
      rows: [
        {
          rowId: gardenId,
          seq: cursor,
          data: { name: 'Garden 4999' },
          clocks: { name: changes.at(-1)!.hlc },
        },
      ],
      nextCursor: cursor,
      hasMore: false,
    });
    const caughtUp = await app.request('/api/sync/pull?cursor=' + cursor, { headers: { cookie } });
    expect(await caughtUp.json()).toEqual({ ops: [], nextCursor: cursor, hasMore: false });
  });

  it('rolls back invalid batches and resolves links introduced later in the same batch', async () => {
    const { app, post, register } = await setup();
    const cookie = await register();
    const create = operation(1, 10, garden, { kind: 'put' });
    const foreign = operation(
      2,
      20,
      { ...garden, householdId: gardenId },
      { kind: 'put', rowId: gardenId2 },
    );
    const rejected = await post(
      '/api/sync/push',
      { deviceId: 'device-a', ops: [create, foreign] },
      cookie,
    );
    expect(await rejected.json()).toEqual({
      accepted: [],
      rejected: [
        { id: create.id, reason: 'Batch rolled back.' },
        { id: foreign.id, reason: 'The record belongs to another household.' },
      ],
    });
    expect(await (await app.request('/api/sync/pull', { headers: { cookie } })).json()).toEqual({
      ops: [],
      nextCursor: 0,
      hasMore: false,
    });
    const area = operation(
      3,
      30,
      {
        gardenId,
        createdAt: timestamp,
        kind: 'bed',
        name: 'North bed',
        shape: 'rect',
        widthCm: 120,
        heightCm: 240,
        diameterCm: null,
        pointsCm: null,
        xCm: 0,
        yCm: 0,
        rotationDeg: 0,
        sun: 'full',
        notes: null,
      },
      { kind: 'put', table: 'areas', rowId: areaId },
    );
    const missing = await post('/api/sync/push', { deviceId: 'device-a', ops: [area] }, cookie);
    expect(await missing.json()).toMatchObject({ accepted: [], rejected: [{ id: area.id }] });
    const resolved = await post(
      '/api/sync/push',
      { deviceId: 'device-a', ops: [area, create] },
      cookie,
    );
    expect(await resolved.json()).toEqual({ accepted: [area.id, create.id], rejected: [] });
  });

  it('makes photo writes idempotent and serves them only with a live session', async () => {
    const { app, register } = await setup();
    const cookie = await register();
    const path = `/api/photos/${photoId}`;
    const jpeg = new Uint8Array(
      await sharp({ create: { width: 3000, height: 1500, channels: 3, background: 'green' } })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer(),
    );
    const put = (body: Uint8Array<ArrayBuffer>, cookie: string, origin = 'http://localhost') =>
      app.request(path, {
        method: 'PUT',
        body,
        headers: { 'content-type': 'image/jpeg', cookie, origin },
      });
    expect((await put(jpeg, '')).status).toBe(401);
    expect((await put(jpeg, cookie, 'http://other.test')).status).toBe(403);
    expect((await put(Uint8Array.of(255, 216, 255, 217), cookie)).status).toBe(400);
    expect((await put(jpeg, cookie)).status).toBe(204);
    expect((await put(jpeg, cookie)).status).toBe(204);
    expect((await put(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), cookie)).status).toBe(409);
    expect((await app.request(path)).status).toBe(401);
    const download = await app.request(path, { headers: { cookie } });
    expect(download.headers.get('content-type')).toBe('image/jpeg');
    expect(download.headers.get('cache-control')).toBe('no-store');
    const normalized = new Uint8Array(await download.arrayBuffer());
    const metadata = await sharp(normalized).metadata();
    expect(metadata).toMatchObject({ width: 1024, height: 2048, format: 'jpeg' });
    expect(metadata.exif).toBeUndefined();
    expect((await put(normalized, cookie)).status).toBe(204);
    const thumb = await app.request(path + '?size=thumbnail', { headers: { cookie } });
    expect(thumb.headers.get('X-Sprout-Photo-Bytes')).toBe(String(normalized.byteLength));
    expect(
      (await app.request(path, { headers: { cookie, 'X-Sprout-Household': 'other' } })).status,
    ).toBe(403);
    expect(await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).toMatchObject({
      width: 200,
      height: 400,
    });
  });

  it('creates a missing preview for a legacy photo without replacing it or enlarging it', async () => {
    const { app, register, client } = await setup();
    const cookie = await register();
    const jpeg = await sharp({
      create: { width: 120, height: 80, channels: 3, background: 'green' },
    })
      .jpeg()
      .toBuffer();
    client
      .prepare('INSERT INTO photo_blobs(household_id,id,jpeg) VALUES(?,?,?)')
      .run(householdId, photoId, jpeg);
    const thumb = await app.request('/api/photos/' + photoId + '?size=thumbnail', {
      headers: { cookie },
    });
    const bytes = Buffer.from(await thumb.arrayBuffer());
    expect(await sharp(bytes).metadata()).toMatchObject({ width: 120, height: 80 });
    expect(client.prepare('SELECT jpeg, thumbnail FROM photo_blobs').get()).toEqual({
      jpeg,
      thumbnail: bytes,
    });
  });
});

describe('household boundaries', () => {
  it('keeps invite rotation owner-only and binds each account to the invited household', async () => {
    const { register, post, app, client } = await setup();
    const owner = await register();
    const members = async (cookie: string) =>
      (await (await app.request('/api/household/members', { headers: { cookie } })).json()) as {
        inviteCode?: string;
        members: unknown[];
      };
    const old = (await members(owner)).inviteCode;
    expect(old).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    const rotate = '/api/household/invite/rotate';
    const next = (await (await post(rotate, {}, owner)).json()) as { inviteCode: string };
    expect(next.inviteCode).not.toBe(old);
    const user = { ...credentials, email: 'member@example.test', displayName: 'Lee' };
    const join = (inviteCode: string) => post('/api/auth/register', { ...user, inviteCode });
    expect((await join(old!)).status).toBe(403);
    const response = await join(next.inviteCode.toLowerCase());
    expect(response.status).toBe(200);
    const cookie = sessionCookie(response);
    expect(await response.json()).toMatchObject({ householdId, profile: { name: 'Lee' } });
    expect(await members(cookie)).not.toHaveProperty('inviteCode');
    expect((await members(owner)).members).toHaveLength(2);
    expect((await post(rotate, {}, cookie)).status).toBe(403);
    expect((await post('/api/auth/login', user)).status).toBe(200);
    expect(client.prepare('SELECT count(*) AS n FROM households').get()).toEqual({ n: 1 });
  });
  it('keeps pre-household UUID owners and existing sessions usable', async () => {
    const { register, app, client, post } = await setup();
    const cookie = await register();
    const id = '7a86aeb4-72d4-4c60-9ef4-72f669f5f9ca';
    client.prepare('UPDATE users SET id=?').run(id);
    client.prepare('UPDATE sessions SET user_id=?').run(id);
    client.prepare('UPDATE households SET invite_code=?').run('legacy-long-unused-code');
    const me = (await (await app.request('/api/me', { headers: { cookie } })).json()) as {
      userId: string;
    };
    expect(me.userId).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(await (await post('/api/auth/login', credentials)).json()).toMatchObject({
      userId: me.userId,
    });
    expect(await (await post('/api/household/invite/rotate', {}, cookie)).json()).toMatchObject({
      inviteCode: expect.stringMatching(/^[A-HJKMNP-Z2-9]{8}$/),
    });
  });
  it('scopes reads, writes, streams, photos and membership to the signed-in household', async () => {
    const { app, client, register, post } = await setup();
    const owner = await register();
    const other = '01ARZ3NDEKTSV4RRFFQ69G5FAA';
    client
      .prepare(
        "INSERT INTO households (id,created_at,updated_at,name,invite_code) VALUES(?,?,?,'Other','ABCD2345')",
      )
      .run(other, timestamp, timestamp);
    client
      .prepare('INSERT INTO settings(key,value,updated_at) VALUES (?,?,?)')
      .run('sync-profile:' + other, JSON.stringify(profile), timestamp);
    const registration = await post('/api/auth/register', {
      ...credentials,
      email: 'second@example.test',
      displayName: 'Other',
      inviteCode: 'ABCD2345',
    });
    const second = sessionCookie(registration);
    const read = (path: string, cookie = second) => app.request(path, { headers: { cookie } });
    const push = (cookie: string, op: ReturnType<typeof operation>) =>
      post('/api/sync/push', { deviceId: op.deviceId, ops: [op] }, cookie);
    expect(
      await (await push(owner, operation(1, 1, garden, { kind: 'put' }))).json(),
    ).toMatchObject({ rejected: [] });
    expect(await (await read('/api/sync/pull')).json()).toMatchObject({ ops: [], nextCursor: 0 });
    expect(await (await read('/api/sync/pull?view=rows')).json()).toMatchObject({
      rows: [],
      nextCursor: 0,
    });
    expect(
      await (await push(second, operation(2, 2, { name: 'Wrong garden' }))).json(),
    ).toMatchObject({ accepted: [] });
    expect(await (await read('/api/household/members')).text()).not.toContain('Gardener');
    const stream = (await read('/api/sync/stream')).body!.getReader();
    try {
      expect(new TextDecoder().decode((await stream.read()).value)).toBe('data: {"cursor":0}\n\n');
    } finally {
      await stream.cancel();
    }
    const path = '/api/photos/' + photoId;
    const photo = await app.request(path, {
      method: 'PUT',
      headers: { origin, cookie: owner, 'content-type': 'image/jpeg' },
      body: new Uint8Array(
        await sharp({ create: { width: 5, height: 5, channels: 3, background: 'green' } })
          .jpeg()
          .toBuffer(),
      ),
    });
    expect(photo.status).toBe(204);
    expect((await read(path)).status).toBe(404);
    expect((await read(path + '?size=thumbnail')).status).toBe(404);
    expect((await read(path, owner)).status).toBe(200);
  });
  it('enforces response policy and body limits without logging secrets', async () => {
    const { config, database } = await setup();
    let logs = '';
    const app = createApp(
      config,
      pino(
        { level: 'info' },
        {
          write: (chunk) => {
            logs += chunk;
          },
        },
      ),
      database,
    );
    const response = await app.request('/healthz');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    await app.request('/api/ics/' + 'X'.repeat(43) + '.ics?test=private', {
      headers: { cookie: 'private-cookie' },
    });
    await app.request('/api/auth/login', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    expect(logs).toContain('request completed');
    expect(logs).not.toContain(credentials.password);
    expect(logs).not.toMatch(/private|XXXXX|garden@example/);
    for (const path of [
      '/api/weather/forecast',
      '/api/calendar/rotate',
      '/api/sync/push',
      '/api/auth/login',
    ]) {
      expect(
        (
          await app.request(path, {
            method: 'POST',
            headers: { origin },
            body: 'a'.repeat(1048577),
          })
        ).status,
      ).toBe(413);
    }
    expect(
      (
        await app.request('/api/photos/' + photoId, {
          method: 'PUT',
          headers: { origin, 'content-length': String(15 * 1024 * 1024 + 1) },
          body: 'photo',
        })
      ).status,
    ).toBe(413);
  });
});
it('converges when independent patches, deletion and explicit restore arrive in any order including creation', async () => {
  const { register, post, client } = await setup();
  const cookie = await register();
  let i = 0;
  await fc.assert(
    fc.asyncProperty(
      fc.shuffledSubarray([0, 1, 2, 3, 4, 5], { minLength: 6, maxLength: 6 }),
      async (order) => {
        const base = ++i * 10;
        const rowId = operation(base, 1, {}).id;
        const patches = [
          { name: 'Earlier' },
          { name: 'Latest' },
          { latitude: 9 },
          { deletedAt: timestamp },
          { deletedAt: null },
        ];
        const ops = [
          operation(base, 1, garden, { kind: 'put', rowId }),
          ...patches.map((_, n) =>
            operation(base + n + 1, n + 2, patches[n]!, {
              rowId,
              kind: n === 3 ? 'delete' : 'patch',
            }),
          ),
        ];
        const shuffled = order.map((i) => ops[i]!);
        expect(
          await (
            await post('/api/sync/push', { deviceId: 'device-a', ops: shuffled }, cookie)
          ).json(),
        ).toEqual({ accepted: shuffled.map((o) => o.id), rejected: [] });
        const row = client.prepare('SELECT data FROM sync_rows WHERE row_id=?').get(rowId) as {
          data: string;
        };
        expect(JSON.parse(row.data)).toMatchObject({
          name: 'Latest',
          latitude: 9,
          deletedAt: null,
        });
      },
    ),
    { numRuns: 25 },
  );
});

describe('sync safeguards', () => {
  const taskId = '01ARZ3NDEKTSV4RRFFQ69G0008';
  const task = {
    createdAt: timestamp,
    gardenId,
    areaId: null,
    plantingId: null,
    type: 'harvest',
    title: 'Beans',
    notes: null,
    dueDate: '2026-04-01',
    completedAt: null,
    completedByUserId: null,
    snoozedUntil: null,
    source: 'manual',
    ruleKey: null,
    userEdited: false,
    recurrence: null,
    assigneeUserId: null,
  };
  async function fixture() {
    const { client, post, register, app } = await setup();
    const cookie = await register();
    const push = (ops: ReturnType<typeof operation>[], headers: Record<string, string> = {}) =>
      post('/api/sync/push', { deviceId: ops[0]!.deviceId, ops }, cookie, headers);
    const send = async (ops: ReturnType<typeof operation>[]) => {
      const result = await push(ops);
      expect(await result.json()).toEqual({ accepted: ops.map((o) => o.id), rejected: [] });
      return result;
    };
    const rows = (table: string) =>
      (
        client.prepare('SELECT data FROM sync_rows WHERE table_name=?').all(table) as {
          data: string;
        }[]
      ).map((r) => JSON.parse(r.data) as Record<string, unknown>);
    const seed = await send([operation(1, 1, garden, { kind: 'put' })]);
    return { send, push, rows, seed, cookie, app };
  }
  it('blocks stale writes and pulls even if a different timeline has reused the same sequence', async () => {
    const { cookie, app, rows, push, seed } = await fixture();
    const marker = seed.headers.get('x-sprout-history')!;
    expect(marker).toContain(':1:');
    const headers = { 'X-Sprout-History': marker.split(':').slice(0, 2).join(':') + ':' + taskId };
    expect((await app.request('/api/sync/pull?cursor=1000', { headers: { cookie } })).status).toBe(
      412,
    );
    expect(
      (await app.request('/api/sync/pull?cursor=1', { headers: { cookie, ...headers } })).status,
    ).toBe(412);
    expect((await push([operation(2, 2, { name: 'stale' })], headers)).status).toBe(412);
    expect(
      (await push([operation(2, 2, { name: 'stale' })], { 'X-Sprout-Cursor': '2' })).status,
    ).toBe(412);
    expect(rows('gardens')[0]?.name).toBe('Garden');
  });
  it('keeps manual harvests independent and counts equal offline completions just once', async () => {
    const { send, rows } = await fixture();
    const entry = {
      createdAt: timestamp,
      deletedAt: null,
      gardenId,
      areaId: null,
      plantingId: null,
      date: '2026-04-01',
      text: 'Beans',
      harvestWeightG: 1021,
      photoIds: [],
    };
    const rowId = stableRecordId('harvest:' + taskId);
    const linked = { ...entry, harvestTaskId: taskId };
    await send([
      operation(2, 2, task, { kind: 'put', table: 'tasks', rowId: taskId }),
      operation(3, 3, linked, { kind: 'put', table: 'journal_entries', rowId }),
    ]);
    const repeat = operation(4, 4, linked, {
      kind: 'put',
      table: 'journal_entries',
      rowId,
      deviceId: 'second',
    });
    await send([repeat]);
    await send([repeat]);
    expect(rows('journal_entries')).toHaveLength(1);
    expect(rows('journal_entries')[0]).toMatchObject({
      harvestWeightG: 1021,
      harvestTaskId: taskId,
    });
    expect(rows('journal_entries')[0]?.conflictingWeightsG).toBeUndefined();
    await send([operation(5, 5, entry, { kind: 'put', table: 'journal_entries', rowId: photoId })]);
    expect(rows('journal_entries')).toHaveLength(2);
  });
  it('converges late device task creation without undoing work or duplicating older IDs', async () => {
    const { send, rows, cookie, app } = await fixture();
    const area = operation(
      2,
      2,
      {
        createdAt: timestamp,
        gardenId,
        kind: 'bed',
        name: 'North bed',
        shape: 'rect',
        widthCm: 120,
        heightCm: 240,
        diameterCm: null,
        pointsCm: null,
        xCm: 0,
        yCm: 0,
        rotationDeg: 0,
        sun: 'full',
        notes: null,
      },
      { kind: 'put', table: 'areas', rowId: areaId },
    );
    const prep = {
      ...task,
      areaId,
      type: 'bed_prep',
      source: 'generated',
      ruleKey: 'prep:week1',
      deletedAt: null,
    };
    const target = { table: 'tasks', rowId: taskId } as const;
    await send([area, operation(3, 3, prep, { ...target, kind: 'put' })]);
    await send([
      operation(4, 4, { userEdited: true, title: 'Custom', completedAt: timestamp }, target),
    ]);
    const late = operation(5, 8, prep, { ...target, deviceId: 'second', kind: 'put' });
    await send([late]);
    await send([late]);
    const log = await (await app.request('/api/sync/pull', { headers: { cookie } })).json();
    expect(log.ops.at(-1).patch).toMatchObject({
      userEdited: true,
      title: 'Custom',
      completedAt: timestamp,
    });
    expect(log.ops.at(-1).hlc > late.hlc).toBe(true);
    await send([operation(6, 9, prep, { ...target, kind: 'put', rowId: photoId })]);
    expect(rows('tasks').filter((t) => !t.deletedAt)).toMatchObject([
      { title: 'Custom', completedAt: timestamp },
    ]);
    await send([operation(7, 10, { deletedAt: timestamp }, { ...target, kind: 'delete' })]);
    await send([operation(8, 11, prep, { ...target, kind: 'put', deviceId: 'third' })]);
    expect(rows('tasks').filter((t) => !t.deletedAt)).toHaveLength(0);
  });
});
