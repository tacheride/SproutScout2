// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { afterEach, expect, test } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';
import { households, syncRows, users } from './schema.js';

const householdId = '01ARZ3NDEKTSV4RRFFQ69G0001';
const gardenId = '01ARZ3NDEKTSV4RRFFQ69G0002';
const areaId = '01ARZ3NDEKTSV4RRFFQ69G0003';
const plantingId = '01ARZ3NDEKTSV4RRFFQ69G0004';
const taskId = '01ARZ3NDEKTSV4RRFFQ69G0005';
const deletedTaskId = '01ARZ3NDEKTSV4RRFFQ69G0006';
const otherHouseholdId = '01ARZ3NDEKTSV4RRFFQ69G0007';
const otherToken = 'a'.repeat(43);
const timestamp = '2026-04-30T10:00:00.000Z';
const origin = 'http://localhost';
let cleanup: (() => Promise<void>) | undefined;

async function setup() {
  const dataDir = await mkdtemp(join(tmpdir(), 'sproutscout-calendar-'));
  const config = loadConfig({ DATA_DIR: dataDir, WEB_DIST_DIR: dataDir });
  const { client, database } = openDatabase(config);
  cleanup = async () => {
    client.close();
    await rm(dataDir, { recursive: true, force: true });
  };
  const app = createApp(config, pino({ level: 'silent' }), database);
  const registration = await app.request('/api/auth/register', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'owner@example.test',
      password: 'calendar test password',
      householdId,
      profile: { name: 'Garden', units: 'imperial', theme: 'light' },
    }),
  });
  expect(registration.status).toBe(200);
  const cookie = registration.headers.get('set-cookie')!.split(';')[0]!;
  return { app, database, cookie };
}

afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
});

test('calendar settings require a session and rotating immediately revokes the old feed', async () => {
  const { app, cookie } = await setup();
  const settings = '/api/calendar/feed';
  const rotate = '/api/calendar/rotate';
  expect((await app.request(settings)).status).toBe(401);
  expect((await app.request(rotate, { method: 'POST', headers: { origin } })).status).toBe(401);
  expect(
    (
      await app.request(rotate, {
        method: 'POST',
        headers: { cookie, origin: 'http://other.test' },
      })
    ).status,
  ).toBe(403);

  const current = await app.request(settings, { headers: { cookie } });
  expect(current.headers.get('cache-control')).toBe('no-store');
  const { path } = (await current.json()) as { path: string };
  expect(path).toMatch(/^\/api\/ics\/[a-z\d_-]{43}\.ics$/i);
  expect((await app.request(path)).status).toBe(200);
  const rotated = await app.request(rotate, { method: 'POST', headers: { cookie, origin } });
  const next = (await rotated.json()) as { path: string };
  expect(next.path).not.toBe(path);
  const revoked = await app.request(path);
  expect(revoked.status).toBe(404);
  expect(revoked.headers.get('cache-control')).toBe('no-store');
  expect((await app.request(next.path)).status).toBe(200);
});

test('a calendar token reads only active task and planting dates in its household', async () => {
  const { app, database, cookie } = await setup();
  const base = { createdAt: timestamp, updatedAt: timestamp, deletedAt: null };
  const store = (table: string, rowId: string, data: object, owner = householdId) =>
    database
      .insert(syncRows)
      .values({
        householdId: owner,
        table,
        rowId,
        data: { ...base, id: rowId, ...data },
        clocks: {},
      })
      .run();

  const garden = {
    name: 'Garden',
    latitude: null,
    longitude: null,
    timezone: 'America/New_York',
    hardinessZone: null,
    lastSpringFrost: null,
    firstFallFrost: null,
    frostAlertThresholdC: 1,
  };
  const task = {
    gardenId,
    areaId,
    plantingId,
    type: 'water',
    title: 'Water tomatoes',
    notes: 'Private task notes',
    dueDate: '2026-05-03',
    completedAt: null,
    completedByUserId: null,
    snoozedUntil: null,
    source: 'manual',
    ruleKey: null,
    userEdited: false,
    recurrence: null,
    assigneeUserId: null,
  };
  store('gardens', gardenId, { ...garden, householdId });
  store('areas', areaId, {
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
  });
  store('plantings', plantingId, {
    areaId,
    plantId: 'tomato',
    label: 'Cherry tomatoes',
    method: 'direct',
    xCm: 5,
    yCm: 5,
    regionPointsCm: null,
    regionPattern: null,
    quantity: 1,
    spacingCmOverride: null,
    sowIndoorDate: null,
    sowDate: '2026-05-01',
    transplantDate: null,
    harvestStart: '2026-07-02',
    harvestEnd: '2026-07-04',
    removeDate: null,
    status: 'planned',
    successionGroupId: null,
    notes: null,
  });
  store('tasks', taskId, task);
  store('tasks', deletedTaskId, { ...task, title: 'Deleted task', deletedAt: timestamp });

  database
    .insert(households)
    .values({ ...base, id: otherHouseholdId, name: 'Other', inviteCode: 'unused' })
    .run();
  database
    .insert(users)
    .values({
      ...base,
      id: 'another-account',
      householdId: otherHouseholdId,
      email: 'other@example.test',
      displayName: 'Other',
      passwordHash: 'unused',
      role: 'owner',
      calendarToken: otherToken,
    })
    .run();
  store('gardens', gardenId, { ...garden, householdId: otherHouseholdId }, otherHouseholdId);
  store(
    'tasks',
    taskId,
    { ...task, areaId: null, plantingId: null, title: 'Other task' },
    otherHouseholdId,
  );

  const settings = await app.request('/api/calendar/feed', { headers: { cookie } });
  const { path } = (await settings.json()) as { path: string };
  const response = await app.request(path);
  expect(response.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
  expect(response.headers.get('cache-control')).toBe('no-store');
  const calendar = await response.text();
  expect(calendar).toContain(`UID:task:${taskId}@sproutscout.local\r\n`);
  expect(calendar).toContain('SUMMARY:Water tomatoes\r\n');
  expect(calendar).toContain('SUMMARY:Sow Cherry tomatoes\r\n');
  expect(calendar).toContain('DTSTART;VALUE=DATE:20260702\r\nDTEND;VALUE=DATE:20260705\r\n');
  expect(calendar).not.toMatch(/Other task|Deleted task|Private task notes/);

  const other = await (
    await app.request(`/api/ics/${otherToken}.ics`, { headers: { cookie } })
  ).text();
  expect(other).toContain('SUMMARY:Other task\r\n');
  expect(other).not.toMatch(/Water tomatoes|Cherry tomatoes/);
});
