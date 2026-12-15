// @vitest-environment node

import BetterSqlite3 from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { eq } from 'drizzle-orm';
import pino from 'pino';
import { expect, it, vi } from 'vitest';
import { loadConfig } from './config.js';
import { materializeRecurringTasks, startRecurringTaskSchedule } from './recurrence.js';
import { gardens, schema, tasks } from './schema.js';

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
  const stop = startRecurringTaskSchedule(database, pino({ level: 'silent' }));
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
