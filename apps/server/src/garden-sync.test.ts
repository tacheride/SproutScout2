import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Op } from '@sproutscout/shared';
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
  return { app, client, post, register };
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
    id: `01ARZ3NDEKTSV4RRFFQ69G6${ordinal.toString().padStart(3, '0')}`,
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
    expect(await (await app.request('/api/me', { headers: { cookie } })).json()).toEqual({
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
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0xff, 0xd9]);
    const put = (body: Uint8Array<ArrayBuffer>, cookie: string, origin = 'http://localhost') =>
      app.request(path, {
        method: 'PUT',
        body,
        headers: { 'content-type': 'image/jpeg', cookie, origin },
      });
    expect((await put(jpeg, '')).status).toBe(401);
    expect((await put(jpeg, cookie, 'http://other.test')).status).toBe(403);
    expect((await put(jpeg, cookie)).status).toBe(204);
    expect((await put(jpeg, cookie)).status).toBe(204);
    expect((await put(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), cookie)).status).toBe(409);
    expect((await app.request(path)).status).toBe(401);
    const download = await app.request(path, { headers: { cookie } });
    expect(download.headers.get('content-type')).toBe('image/jpeg');
    expect(download.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(jpeg);
  });
});
