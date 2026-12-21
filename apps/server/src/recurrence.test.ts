// @vitest-environment node

import BetterSqlite3 from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { materializeRecurringTasks, startRecurringTaskSchedule } from './recurrence.js';
import { gardens, ops, schema, tasks } from './schema.js';

it('materializes on startup and daily, preserving earlier instances', () => {
  const client = new BetterSqlite3(':memory:');
  const database = drizzle(client, { schema });
  migrate(database, { migrationsFolder: loadConfig().MIGRATIONS_DIR });
  const date = new Date('2026-03-08T03:00:00.000Z');
  const timestamp = date.toISOString();
  const gardenId = '01JGFJJZ000000000000000000';
  const templateId = '01JGFJJZ000000000000000002';
  database
    .insert(gardens)
    .values({
      id: gardenId,
      householdId: '01JGFJJZ000000000000000001',
      name: 'Kitchen garden',
      timezone: 'America/Chicago',
      frostAlertThresholdC: 2,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .run();
  database
    .insert(tasks)
    .values({
      id: templateId,
      gardenId,
      type: 'water',
      title: 'Water seedlings',
      dueDate: '2026-03-07',
      source: 'manual',
      recurrence: 'FREQ=DAILY',
      userEdited: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .run();

  const occurrences = () =>
    database.select().from(tasks).where(eq(tasks.source, 'recurring')).orderBy(tasks.dueDate).all();
  vi.useFakeTimers();
  vi.setSystemTime(date);
  const stop = startRecurringTaskSchedule(
    () => materializeRecurringTasks(database),
    pino({ level: 'silent' }),
  );
  try {
    expect(occurrences()).toHaveLength(30);
    const first = occurrences()[0]!;
    expect(first).toMatchObject({ dueDate: '2026-03-07', recurrence: null });
    database.update(tasks).set({ completedAt: timestamp }).where(eq(tasks.id, first.id)).run();
    expect(materializeRecurringTasks(database, date)).toBe(0);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(occurrences()).toHaveLength(31);
    expect(occurrences().at(-1)?.dueDate).toBe('2026-04-06');
    expect(occurrences()[0]?.completedAt).toBe(timestamp);
  } finally {
    stop();
    vi.useRealTimers();
    client.close();
  }
});

it('extends the calendar feed and sync log for 60 days without another browser visit', async () => {
  const client = new BetterSqlite3(':memory:');
  const database = drizzle(client, { schema });
  const config = loadConfig({ WEATHER_ENABLED: 'false' });
  migrate(database, { migrationsFolder: config.MIGRATIONS_DIR });
  const app = createApp(config, pino({ level: 'silent' }), database);
  const id = (n: number) => '01ARZ3NDEKTSV4RRFFQ69G' + String(n).padStart(4, '0');
  const householdId = id(1);
  const gardenId = id(2);
  const date = new Date('2026-05-01T12:00:00Z');
  const timestamp = date.toISOString();
  const headers = new Headers({ origin: 'http://localhost', 'content-type': 'application/json' });
  const post = (path: string, body: object) =>
    app.request(path, { method: 'POST', headers, body: JSON.stringify(body) });
  try {
    const account = await post('/api/auth/register', {
      email: 'grower@example.test',
      password: 'disposable calendar test',
      householdId,
      profile: { name: 'Garden', units: 'imperial', theme: 'light' },
    });
    expect(account.status).toBe(200);
    headers.set('cookie', account.headers.get('set-cookie')!.split(';')[0]!);
    const base = { createdAt: timestamp, updatedAt: timestamp, deletedAt: null };
    const makePut = (n: number, table: string, rowId: string, values: object) => ({
      id: id(n),
      table,
      rowId,
      deviceId: 'test',
      hlc: `${date.getTime()}:000000:test`,
      kind: 'put',
      patch: { ...base, ...values, id: rowId },
    });
    const seeded = await post('/api/sync/push', {
      deviceId: 'test',
      ops: [
        makePut(10, 'gardens', gardenId, {
          householdId,
          name: 'Calendar garden',
          latitude: null,
          longitude: null,
          timezone: 'America/Chicago',
          hardinessZone: null,
          lastSpringFrost: null,
          firstFallFrost: null,
          frostAlertThresholdC: 0,
        }),
        makePut(11, 'tasks', id(3), {
          gardenId,
          areaId: null,
          plantingId: null,
          type: 'water',
          title: 'Water seedlings',
          notes: null,
          dueDate: '2026-05-01',
          completedAt: null,
          completedByUserId: null,
          snoozedUntil: null,
          source: 'manual',
          ruleKey: null,
          userEdited: false,
          recurrence: 'FREQ=DAILY',
          assigneeUserId: null,
        }),
      ],
    });
    expect(await seeded.json()).toMatchObject({ accepted: [id(10), id(11)], rejected: [] });
    expect(app.checkRecurringTasks!(date)).toBe(30);
    const initial = await (await app.request('/api/sync/pull', { headers })).json();
    expect(initial.ops).toHaveLength(32);
    const instances = initial.ops.filter(
      (op: { patch: { source: string } }) => op.patch.source === 'recurring',
    );
    const [deleted, completed] = instances;
    const markTask = (n: number, rowId: string, patch: object) => ({
      ...makePut(n, 'tasks', rowId, {}),
      kind: 'patch',
      hlc: `${date.getTime()}:000001:test`,
      patch,
    });
    const marked = await post('/api/sync/push', {
      deviceId: 'test',
      ops: [
        markTask(12, deleted.rowId, { deletedAt: timestamp }),
        markTask(13, completed.rowId, { completedAt: timestamp }),
      ],
    });
    expect(await marked.json()).toMatchObject({ accepted: [id(12), id(13)], rejected: [] });
    expect(app.checkRecurringTasks!(date)).toBe(0);
    const { path } = await (await app.request('/api/calendar/feed', { headers })).json();
    const calendar = async () => (await app.request(path)).text();
    expect(await calendar()).not.toContain('DTSTART;VALUE=DATE:20260531');
    const cursor = Math.max(
      ...database
        .select({ seq: ops.seq })
        .from(ops)
        .all()
        .map(({ seq }) => seq),
    );
    let resumeCursor: number;
    const stream = (await app.request('/api/sync/stream', { headers })).body!.getReader();
    try {
      const decoder = new TextDecoder();
      expect(decoder.decode((await stream.read()).value)).toContain(`"cursor":${cursor}`);
      // A daily run on May 2 extends the 30-day window through May 31.
      const nextDay = new Date('2026-05-02T12:00:00Z');
      expect(app.checkRecurringTasks!(nextDay)).toBe(1);
      const pulled = await (
        await app.request('/api/sync/pull?cursor=' + cursor, { headers })
      ).json();
      expect(decoder.decode((await stream.read()).value)).toContain(
        `"cursor":${pulled.nextCursor}`,
      );
      resumeCursor = pulled.nextCursor;
      expect(pulled.ops).toHaveLength(1);
      expect(pulled.ops[0]).toMatchObject({
        patch: { source: 'recurring', dueDate: '2026-05-31' },
      });
      const feed = await calendar();
      expect(feed).toContain('DTSTART;VALUE=DATE:20260531');
      expect(feed).not.toContain('DTSTART;VALUE=DATE:20260501');
      expect(app.checkRecurringTasks!(nextDay)).toBe(0);
    } finally {
      await stream.cancel();
    }
    // Run the daily server job without any browser requests, then reconnect.
    for (let day = 2; day <= 61; day++) {
      const now = new Date(date.getTime() + day * 86400000);
      expect(app.checkRecurringTasks!(now)).toBe(1);
      expect(app.checkRecurringTasks!(now)).toBe(0);
    }
    const catchup = await (
      await app.request('/api/sync/pull?cursor=' + resumeCursor, { headers })
    ).json();
    expect(catchup.ops).toHaveLength(60);
    const dates = catchup.ops.map((op: { patch: { dueDate: string } }) => op.patch.dueDate);
    expect(dates).toEqual(
      Array.from({ length: 60 }, (_, i) =>
        new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10),
      ),
    );
    const lateFeed = await calendar();
    expect(lateFeed.match(/DTSTART;VALUE=DATE:20260730/g)).toHaveLength(1);
    expect(lateFeed).not.toContain('DTSTART;VALUE=DATE:20260501');
  } finally {
    client.close();
  }
});
