// @vitest-environment node
import { createECDH } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { afterEach, expect, test, vi } from 'vitest';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';
import { addOwnerAuth } from './owner-auth.js';
import { addPush, sendPush } from './push.js';
import { households, pushSubscriptions, settings } from './schema.js';

const settingsPath = '/api/push/settings';
const subscribePath = '/api/push/subscribe';
const origin = 'http://localhost';
const householdId = '01ARZ3NDEKTSV4RRFFQ69G0001';
const credentials = { email: 'owner@example.test', password: 'notification test password' };
const endpoint = 'https://fcm.googleapis.com/fcm/send/device-token';
const keys = {
  p256dh: createECDH('prime256v1').generateKeys('base64url'),
  auth: Buffer.alloc(16, 1).toString('base64url'),
};
const browserSubscription = { endpoint, expirationTime: null, keys };
const payload = { title: 'Frost expected', body: 'Cover tender plants tonight.', tag: 'frost' };
let cleanup: (() => Promise<void>) | undefined;

async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'sproutscout-push-'));
  const config = loadConfig({ DATA_DIR: dataDir });
  let { client, database } = openDatabase(config);
  cleanup = async () => {
    if (client.open) client.close();
    await rm(dataDir, { recursive: true, force: true });
  };
  function createTestApp() {
    const app = new Hono();
    addPush(app, database, addOwnerAuth(app, database, config), config.WEATHER_ENABLED);
    return app;
  }
  let app = createTestApp();
  function request(path: string, method: string, cookie?: string, body?: unknown) {
    const headers = new Headers({ origin });
    if (cookie) headers.set('cookie', cookie);
    if (body !== undefined) headers.set('content-type', 'application/json');
    return app.request(path, { method, headers, body: JSON.stringify(body) });
  }
  async function startSession(path: string, body: unknown) {
    const response = await request('/api/auth/' + path, 'POST', undefined, body);
    expect(response.status).toBe(200);
    return response.headers.get('set-cookie')!.split(';')[0]!;
  }
  const cookie = await startSession('register', {
    ...credentials,
    householdId,
    profile: { name: 'Garden', units: 'imperial', theme: 'light' },
  });
  return {
    get database() {
      return database;
    },
    request,
    cookie,
    anotherSession: () => startSession('login', credentials),
    anotherMember: () =>
      startSession('register', {
        ...credentials,
        email: 'member@example.test',
        displayName: 'Member',
        inviteCode: database.select({ code: households.inviteCode }).from(households).get()!.code,
      }),
    restart() {
      client.close();
      ({ client, database } = openDatabase(config));
      app = createTestApp();
    },
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup?.();
  cleanup = undefined;
});

test('push routes require a session and preferences persist per user across restarts', async () => {
  const testApp = await setup();
  const { request, cookie } = testApp;
  const member = await testApp.anotherMember();
  expect((await request(settingsPath, 'GET')).status).toBe(401);
  expect((await request(settingsPath, 'PUT', undefined, {})).status).toBe(401);
  expect((await request(subscribePath, 'POST', undefined, browserSubscription)).status).toBe(401);
  expect((await request(subscribePath, 'DELETE', undefined, { endpoint })).status).toBe(401);

  const initial = await request(settingsPath, 'GET', cookie);
  expect(initial.headers.get('cache-control')).toBe('no-store');
  const { publicKey, preferences, endpoints } = await initial.json();
  expect(Buffer.from(publicKey, 'base64url')).toHaveLength(65);
  expect(endpoints).toEqual([]);
  expect(preferences).toEqual({
    morning: false,
    morningTime: '08:00',
    frost: false,
    thresholdF: 32,
    location: null,
  });
  const invalid = [
    { frost: true },
    { thresholdF: 66 },
    { thresholdF: -41 },
    { morningTime: '24:00' },
    { location: { latitude: 91, longitude: 24 } },
  ];
  for (const fields of invalid) {
    expect((await request(settingsPath, 'PUT', cookie, { ...preferences, ...fields })).status).toBe(
      400,
    );
  }

  const updated = await request(settingsPath, 'PUT', cookie, {
    morning: true,
    morningTime: '07:30',
    frost: true,
    thresholdF: 34,
    location: { latitude: 47.627, longitude: -122.321 },
  });
  expect(updated.status).toBe(200);
  const saved = await updated.json();
  expect(saved).toEqual({
    publicKey,
    weatherEnabled: true,
    preferences: {
      morning: true,
      morningTime: '07:30',
      frost: true,
      thresholdF: 34,
      location: { latitude: 47.63, longitude: -122.32 },
    },
    endpoints: [],
  });
  const storedVapid = () =>
    testApp.database
      .select()
      .from(settings)
      .all()
      .find(({ key }) => key === 'push:vapid');
  const vapid = storedVapid();
  expect(vapid?.value).toEqual({ publicKey, privateKey: expect.any(String) });
  testApp.restart();
  expect(storedVapid()).toEqual(vapid);
  expect(await (await request(settingsPath, 'GET', cookie)).json()).toEqual(saved);
  expect((await (await request(settingsPath, 'GET', member)).json()).preferences).toEqual(
    preferences,
  );
});

test('subscriptions reject unsafe endpoints and invalid keys', async () => {
  const { request, cookie, database } = await setup();
  for (const invalidEndpoint of [
    'http://fcm.googleapis.com/fcm/send/token',
    'https://127.0.0.1/fcm/send/token',
    'https://fcm.googleapis.com@localhost/fcm/send/token',
    'https://fcm.googleapis.com.other.example/fcm/send/token',
    'https://fcm.googleapis.com:8443/fcm/send/token',
    'https://fcm.googleapis.com/other/path',
    endpoint + '?next=https://localhost',
    endpoint + '#fragment',
    endpoint + '\n',
    'https://web.push.apple.com.other.example/token',
    'https://wns2-region.notify.windows.com/w/?token=abc&other=def',
  ]) {
    expect(
      (
        await request(subscribePath, 'POST', cookie, {
          ...browserSubscription,
          endpoint: invalidEndpoint,
        })
      ).status,
    ).toBe(400);
  }
  for (const invalidKeys of [
    { p256dh: 'eA', auth: keys.auth },
    { p256dh: keys.p256dh, auth: 'eA' },
    {
      p256dh: Buffer.concat([Buffer.of(4), Buffer.alloc(64)]).toString('base64url'),
      auth: keys.auth,
    },
  ]) {
    expect(
      (await request(subscribePath, 'POST', cookie, { ...browserSubscription, keys: invalidKeys }))
        .status,
    ).toBe(400);
  }
  expect(database.select().from(pushSubscriptions).all()).toEqual([]);
  for (const providerEndpoint of [
    'https://fcm.googleapis.com/fcm/send/token:long-token',
    'https://updates.push.services.mozilla.com/wpush/v2/token',
    'https://web.push.apple.com/token',
    'https://wns2-region.notify.windows.com/w/?token=a%2Fb%3D',
  ]) {
    expect(
      (
        await request(subscribePath, 'POST', cookie, {
          ...browserSubscription,
          endpoint: providerEndpoint,
        })
      ).status,
    ).toBe(204);
  }
});

test('a subscription follows its own browser session and cannot be claimed by another account', async () => {
  const testApp = await setup();
  const { request, cookie, database } = testApp;
  const otherSession = await testApp.anotherSession();
  const member = await testApp.anotherMember();
  const endpointsFor = async (session: string) =>
    (await (await request(settingsPath, 'GET', session)).json()).endpoints;
  expect((await request(subscribePath, 'POST', cookie, browserSubscription)).status).toBe(204);
  expect(await endpointsFor(cookie)).toEqual([endpoint]);
  expect(await endpointsFor(otherSession)).toEqual([]);
  expect(await endpointsFor(member)).toEqual([]);
  expect((await request(subscribePath, 'POST', member, browserSubscription)).status).toBe(409);
  expect((await request(subscribePath, 'DELETE', member, { endpoint })).status).toBe(204);
  expect(await endpointsFor(cookie)).toEqual([endpoint]);

  expect((await request(subscribePath, 'POST', otherSession, browserSubscription)).status).toBe(
    204,
  );
  expect((await request(subscribePath, 'POST', otherSession, browserSubscription)).status).toBe(
    204,
  );
  expect(await endpointsFor(cookie)).toEqual([]);
  expect(await endpointsFor(otherSession)).toEqual([endpoint]);
  expect(database.select().from(pushSubscriptions).all()).toHaveLength(1);
  expect((await request(subscribePath, 'DELETE', cookie, { endpoint })).status).toBe(204);
  expect(await endpointsFor(otherSession)).toEqual([endpoint]);
  expect((await request(subscribePath, 'DELETE', otherSession, { endpoint })).status).toBe(204);
  expect(await endpointsFor(otherSession)).toEqual([]);
  expect((await request(subscribePath, 'POST', otherSession, browserSubscription)).status).toBe(
    204,
  );
  expect((await request('/api/auth/logout', 'POST', otherSession)).status).toBe(204);
  expect(database.select().from(pushSubscriptions).all()).toEqual([]);
  expect((await request(settingsPath, 'GET', otherSession)).status).toBe(401);
});

test('sendPush generates an encrypted request, rejects redirects, and removes expired endpoints', async () => {
  const { request, cookie, database } = await setup();
  let statusCode = 201;
  const write = vi.fn();
  const callback = (_options: https.RequestOptions, respond: (message: IncomingMessage) => void) =>
    Object.assign(new EventEmitter(), {
      write,
      end() {
        const response = Object.assign(new EventEmitter(), {
          statusCode,
          headers: { location: 'https://127.0.0.1/secret' },
        }) as IncomingMessage;
        respond(response);
        response.emit('data', 'private provider response');
        response.emit('end');
      },
    });
  const httpsRequest = vi
    .spyOn(https, 'request')
    .mockImplementation(callback as unknown as typeof https.request);

  await request(subscribePath, 'POST', cookie, browserSubscription);
  const first = database.select().from(pushSubscriptions).get()!;
  await sendPush(database, first, payload);
  expect(httpsRequest).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      hostname: 'fcm.googleapis.com',
      path: '/fcm/send/device-token',
      method: 'POST',
      timeout: 5000,
      headers: expect.objectContaining({
        Authorization: expect.stringMatching(/^vapid /),
        'Content-Encoding': 'aes128gcm',
      }),
    }),
    expect.any(Function),
  );
  const encrypted = write.mock.calls[0]![0] as Buffer;
  expect(Buffer.isBuffer(encrypted)).toBe(true);
  expect(encrypted.includes(payload.body)).toBe(false);

  statusCode = 302;
  await expect(sendPush(database, first, payload)).rejects.toThrow(
    /^Push delivery failed \(HTTP 302\)\.$/,
  );
  expect(httpsRequest).toHaveBeenCalledTimes(2);
  expect(database.select().from(pushSubscriptions).get()).toEqual(first);
  for (const endedStatus of [404, 410]) {
    statusCode = endedStatus;
    await request(subscribePath, 'POST', cookie, browserSubscription);
    const subscribed = database.select().from(pushSubscriptions).get()!;
    await sendPush(database, subscribed, payload);
    expect(database.select().from(pushSubscriptions).get()).toBeUndefined();
  }
  await sendPush(database, first, payload);
  expect(httpsRequest).toHaveBeenCalledTimes(4);
});
