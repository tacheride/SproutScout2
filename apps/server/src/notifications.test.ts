// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { afterEach, expect, it, vi } from 'vitest';
import { datedTaskId } from '@sproutscout/core/recurrence';
import { isoDateSchema } from '@sproutscout/shared';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';
import { readGardens } from './garden-records.js';
import { legacyLocation } from './legacy-gardens.js';
import { materializeRecurringTasks } from './recurrence.js';
import { runNotifications, startNotificationSchedule } from './notifications.js';
import {
  gardens,
  tasks,
  households,
  ops,
  users,
  pushSubscriptions,
  sessions,
  settings,
  syncRows,
} from './schema.js';
import type { Preferences, sendPush } from './push.js';

const id = (i: number) => '01ARZ3NDEKTSV4RRFFQ69G' + String(i).padStart(4, '0');
const householdId = id(1),
  gardenId = id(2),
  userId = id(3),
  areaId = id(4);
const stamp = '2026-05-12T12:59:00.000Z';
const logger = pino({ level: 'silent' });
const frost = { frost: true, location: { latitude: 40, longitude: -88 } };
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
});

async function setup() {
  const DATA_DIR = await mkdtemp(join(tmpdir(), 'sproutscout-alerts-'));
  const { database: db, client } = openDatabase(loadConfig({ DATA_DIR }));
  cleanups.push(async () => {
    client.close();
    await rm(DATA_DIR, { force: true, recursive: true });
  });
  const dates = { createdAt: stamp, updatedAt: stamp };
  db.insert(households)
    .values({ id: householdId, name: 'Test', inviteCode: 'ABC23456', ...dates })
    .run();
  function prefs(changes: Partial<Preferences>, user = userId) {
    const value = {
      morning: false,
      frost: false,
      morningTime: '08:00',
      thresholdF: 32,
      location: null,
      ...changes,
    };
    db.insert(settings)
      .values({ key: 'push:preferences:' + user, value, updatedAt: stamp })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
      .run();
  }
  function enroll(user: string, session = user) {
    db.insert(users)
      .values({
        id: user,
        householdId,
        displayName: 'Test',
        role: 'member',
        passwordHash: 'test',
        email: user + '@example.test',
        calendarToken: user,
        ...dates,
      })
      .onConflictDoNothing()
      .run();
    db.insert(sessions)
      .values({
        id: session,
        tokenHash: session,
        userId: user,
        createdAt: stamp,
        lastSeenAt: stamp,
        expiresAt: '2026-06-01T00:00:00.000Z',
      })
      .run();
    db.insert(pushSubscriptions)
      .values({
        id: session,
        userId: user,
        endpoint: 'test:' + session,
        p256dh: 'fake',
        auth: 'fake',
        createdAt: stamp,
      })
      .run();
  }
  enroll(userId);
  const defaults = {
    gardens: {
      householdId,
      name: 'Garden',
      timezone: 'America/Chicago',
      latitude: null,
      longitude: null,
      hardinessZone: null,
      lastSpringFrost: null,
      firstFallFrost: null,
      frostAlertThresholdC: 1,
    },
    areas: {
      gardenId,
      kind: 'bed',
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
    plantings: {
      areaId,
      method: 'transplant',
      label: null,
      xCm: 5,
      yCm: 5,
      regionPointsCm: null,
      regionPattern: null,
      quantity: 1,
      spacingCmOverride: null,
      sowIndoorDate: null,
      sowDate: null,
      harvestStart: null,
      harvestEnd: null,
      removeDate: null,
      successionGroupId: null,
      notes: null,
    },
    tasks: {
      gardenId,
      areaId: null,
      plantingId: null,
      type: 'water',
      title: 'Water plants',
      notes: null,
      dueDate: '2026-05-12',
      completedAt: null,
      completedByUserId: null,
      snoozedUntil: null,
      source: 'manual',
      ruleKey: null,
      userEdited: false,
      recurrence: null,
      assigneeUserId: null,
    },
    plant_overrides: { householdId },
  };
  function put(table: keyof typeof defaults, rowId: string, fields: Record<string, unknown>) {
    const data = { id: rowId, deletedAt: null, ...dates, ...defaults[table], ...fields };
    db.insert(syncRows)
      .values({ table, rowId, householdId, data, clocks: {} })
      .onConflictDoUpdate({
        target: [syncRows.householdId, syncRows.table, syncRows.rowId],
        set: { data },
      })
      .run();
  }
  put('gardens', gardenId, { householdId, timezone: 'America/Chicago' });
  put('areas', areaId, { gardenId, name: 'South bed' });
  put('plantings', id(5), {
    areaId,
    plantId: 'tomato',
    status: 'growing',
    transplantDate: '2026-05-01',
  });
  const task = (i: number, fields: Record<string, unknown>) => put('tasks', id(i), fields);
  const forecast = vi.fn(async () => ({
    fetchedAt: stamp,
    hours: [
      { time: '2026-05-13T05:00:00Z', temperatureC: 0 },
      { time: '2026-05-13T06:00:00Z', temperatureC: -1 },
    ],
  }));
  const catalog = async () => [
    {
      slug: 'tomato',
      commonName: 'Tomato',
      category: 'warm_season',
      lifeCycle: 'annual',
      frostTolerant: null,
    },
  ];
  const send = vi.fn<typeof sendPush>().mockResolvedValue(undefined),
    notify = vi.fn();
  const run = (date = stamp) =>
    runNotifications(db, { forecast, catalog, send, notify, logger }, new Date(date));
  return { db, prefs, task, enroll, put, notify, forecast, send, run };
}

it('uses one synced protection task for a night across accounts, preserving dismissed work', async () => {
  const { db, prefs, send, notify, run, enroll, put } = await setup();
  prefs(frost);
  enroll(id(6));
  prefs({ ...frost, thresholdF: 29 }, id(6));
  await run();
  await run();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]![2]).toMatchObject({
    title: 'Frost risk · 30 °F',
    body: expect.stringContaining('Tomato · South bed (assumed)'),
  });
  const frostId = datedTaskId('frost:' + gardenId, isoDateSchema.parse('2026-05-12'));
  const row = db.select().from(syncRows).where(eq(syncRows.rowId, frostId)).get();
  expect(row?.data).toMatchObject({
    type: 'frost_protect',
    source: 'weather',
    dueDate: '2026-05-12',
    ruleKey: 'frost:2026-05-12',
  });
  expect(notify).toHaveBeenCalledWith(householdId);
  put('tasks', frostId, { ...row!.data, deletedAt: stamp });
  prefs(frost, id(6));
  await run();
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1]![1].userId).toBe(id(6));
  expect(db.select().from(ops).all()).toHaveLength(1);
  expect(notify).toHaveBeenCalledTimes(1);
  expect(db.select().from(syncRows).where(eq(syncRows.rowId, frostId)).get()?.data.deletedAt).toBe(
    stamp,
  );
});

it('honors tolerance overrides, disabled preferences, expiry and stale forecasts', async () => {
  const { db, run, forecast, prefs, send, put } = await setup();
  await run();
  expect(forecast).not.toHaveBeenCalled();
  prefs(frost);
  await run('2026-05-12T16:00:00Z');
  expect(send).not.toHaveBeenCalled();
  put('plant_overrides', id(9), { plantId: 'tomato', field: 'frostTolerant', value: true });
  await run();
  expect(send).toHaveBeenCalledTimes(1);
  expect(db.select().from(ops).all()).toHaveLength(0);
  forecast.mockClear();
  await run('2026-06-01T01:00:00Z');
  expect(forecast).not.toHaveBeenCalled();
});

it('sends only at the configured local time and keeps recurring, snoozed and assigned work aligned', async () => {
  const { db, prefs, run, task, send, forecast, put } = await setup();
  prefs({ morning: true });
  task(10, { assigneeUserId: userId });
  task(11, { assigneeUserId: id(6) });
  task(12, { completedAt: stamp });
  task(13, { snoozedUntil: '2026-05-13T13:00:00Z' });
  task(14, { dueDate: '2026-05-11', snoozedUntil: stamp, title: 'Weed' });
  task(15, { deletedAt: stamp });
  task(16, { recurrence: 'FREQ=DAILY', title: 'Feed peas' });
  task(17, { recurrence: 'FREQ=DAILY', title: 'Already finished' });
  put('tasks', datedTaskId(id(17), isoDateSchema.parse('2026-05-12')), {
    gardenId,
    completedAt: stamp,
  });
  await run();
  expect(send).not.toHaveBeenCalled();
  const eight = '2026-05-12T13:00:00Z';
  await Promise.all([run(eight), run(eight)]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]![2].title).toBe('3 garden tasks due today');
  expect(send.mock.calls[0]![2].body).toContain('Feed peas');
  expect(send.mock.calls[0]![2].body).toContain('Weed');
  prefs({ morning: true, morningTime: '09:15' });
  await run('2026-05-12T14:15:00Z');
  expect(send).toHaveBeenCalledTimes(1);
  await run('2026-05-13T14:15:00Z');
  expect(send).toHaveBeenCalledTimes(2);
  db.delete(syncRows).where(eq(syncRows.table, 'tasks')).run();
  await run('2026-05-14T14:15:00Z');
  expect(send).toHaveBeenCalledTimes(2);
  expect(forecast).not.toHaveBeenCalled();
});

it('combines household gardens into a single morning digest', async () => {
  const { prefs, put, task, run, send } = await setup();
  prefs({ morning: true });
  put('gardens', id(9), { householdId, timezone: 'America/Chicago' });
  task(10, {});
  task(11, { gardenId: id(9), title: 'Harvest peas' });
  await run('2026-05-12T13:00:00Z');
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]![2].title).toBe('2 garden tasks due today');
});

it('checks every minute on a fake clock and never repeats a digest after a transport timeout', async () => {
  const { prefs, run, send, task } = await setup();
  task(7, {});
  prefs({ morning: true });
  send.mockRejectedValueOnce(Error('timed out'));
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(stamp));
  const stop = startNotificationSchedule(() => run(new Date().toISOString()), logger);
  try {
    await vi.advanceTimersByTimeAsync(60000);
    expect(send).toHaveBeenCalledTimes(1);
    await run(new Date().toISOString());
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    await stop();
  }
});

it('keeps only valid tasks in active garden areas and reserves dismissed IDs', async () => {
  const { db, put, task } = await setup();
  put('gardens', id(6), { householdId: id(9) });
  put('gardens', id(7), {});
  task(10, { areaId, recurrence: 'FREQ=DAILY' });
  task(11, {});
  task(12, { deletedAt: stamp });
  task(13, { id: id(14) });
  task(15, { areaId, gardenId: id(7) });
  task(16, { title: null });
  for (const scope of ['calendar', 'digest', 'recurrence'] as const) {
    const records = readGardens(db, householdId, scope);
    expect(records.map((r) => r.garden.id)).toEqual([gardenId, id(7)]);
    expect(records[1]!.tasks).toEqual([]);
    expect(records[0]!.tasks.map((t) => t.id)).toEqual(
      scope === 'recurrence' ? [id(10)] : [id(10), id(11)],
    );
  }
  put('areas', areaId, { name: 'South bed', deletedAt: stamp });
  const [garden] = readGardens(db, householdId, 'digest');
  expect(readGardens(db, householdId, 'frost')[0]!.plantings).toEqual([]);
  expect(garden!.tasks.map((t) => t.id)).toEqual([id(11)]);
  expect(garden!.knownTaskIds.has(id(12))).toBe(true);
  expect(readGardens(db, householdId, 'recurrence')[0]!.tasks).toEqual([]);
});

it('keeps legacy jobs isolated even after the synced garden is deleted', async () => {
  const { db, put } = await setup();
  const dates = { createdAt: stamp, updatedAt: stamp };
  db.insert(households)
    .values({ id: id(20), name: 'Legacy', inviteCode: 'DEF23456', ...dates })
    .run();
  for (const [household, garden, template] of [
    [1, 2, 10],
    [20, 21, 22],
  ] as const) {
    db.insert(gardens)
      .values({
        id: id(garden),
        householdId: id(household),
        name: 'Legacy',
        timezone: 'UTC',
        latitude: 40,
        longitude: -88,
        frostAlertThresholdC: 2,
        ...dates,
      })
      .run();
    db.insert(tasks)
      .values({
        id: id(template),
        gardenId: id(garden),
        type: 'water',
        title: 'Water',
        dueDate: '2026-05-12',
        source: 'manual',
        recurrence: 'FREQ=DAILY',
        userEdited: false,
        ...dates,
      })
      .run();
  }
  expect(legacyLocation(db, gardenId)).toBeUndefined();
  put('gardens', gardenId, { deletedAt: stamp });
  expect(legacyLocation(db, gardenId)).toBeUndefined();
  expect(legacyLocation(db, id(21))).toEqual({ latitude: 40, longitude: -88 });
  expect(readGardens(db, householdId, 'calendar')).toEqual([]);
  expect(materializeRecurringTasks(db, new Date(stamp))).toBe(30);
  expect(db.select().from(tasks).where(eq(tasks.gardenId, gardenId)).all()).toMatchObject([
    { id: id(10) },
  ]);
});

it('skips frost tasks and alerts for gardens deleted during a forecast request', async () => {
  const { db, prefs, put, forecast, run, send } = await setup();
  prefs(frost);
  const fetch = forecast.getMockImplementation()!;
  forecast.mockImplementationOnce(async () => {
    put('gardens', gardenId, { deletedAt: stamp });
    return fetch();
  });
  await run();
  expect(forecast).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
  expect(db.select().from(ops).all()).toEqual([]);
});

it('skips a missing local digest minute and sends once during a repeated hour in Chicago', async () => {
  const { db, prefs, task, run, send } = await setup();
  db.update(sessions).set({ expiresAt: '2026-12-01T00:00:00.000Z' }).run();
  prefs({ morning: true, morningTime: '02:30' });
  task(10, { dueDate: '2026-03-08', title: 'Spring watering' });
  await run('2026-03-08T07:30:00Z');
  await run('2026-03-08T08:30:00Z');
  expect(send).not.toHaveBeenCalled();
  task(11, { dueDate: '2026-03-09', title: 'Monday watering' });
  await run('2026-03-09T07:30:00Z');
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]![2].body).toContain('Monday watering');
  prefs({ morning: true, morningTime: '01:30' });
  task(12, { dueDate: '2026-11-01', title: 'Fall watering' });
  await run('2026-11-01T06:30:00Z');
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1]![2].body).toContain('Fall watering');
  await run('2026-11-01T07:30:00Z');
  expect(send).toHaveBeenCalledTimes(2);
});
