import 'fake-indexeddb/auto';
import { gardenSchema, taskSchema } from '@sproutscout/shared';
import { afterEach, expect, it } from 'vitest';
import { db } from './database.js';
import { materializeRecurringTasks } from './recurrence.js';

const now = new Date('2026-03-08T03:00:00.000Z');
const timestamp = now.toISOString();
const garden = gardenSchema.parse({
  id: '01JGFJJZ000000000000000000',
  householdId: '01JGFJJZ000000000000000001',
  name: 'Kitchen garden',
  latitude: null,
  longitude: null,
  timezone: 'America/Chicago',
  hardinessZone: null,
  lastSpringFrost: null,
  firstFallFrost: null,
  frostAlertThresholdC: 2,
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt: null,
});
const template = taskSchema.parse({
  id: '01JGFJJZ000000000000000002',
  gardenId: garden.id,
  plantingId: null,
  areaId: null,
  type: 'water',
  title: 'Water seedlings',
  notes: 'Check soil first.',
  dueDate: '2026-03-07',
  completedAt: null,
  completedByUserId: null,
  snoozedUntil: null,
  source: 'manual',
  ruleKey: null,
  userEdited: false,
  recurrence: 'FREQ=DAILY',
  assigneeUserId: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt: null,
});

afterEach(async () => {
  await db.delete();
});

it('materializes a garden-local 30-day window once, including for concurrent app openings', async () => {
  await db.gardens.add(garden);
  await db.tasks.add(template);
  expect(
    await Promise.all([materializeRecurringTasks(now), materializeRecurringTasks(now)]),
  ).toEqual([30, 0]);

  const occurrences = await db.tasks
    .orderBy('dueDate')
    .filter((task) => task.source === 'recurring')
    .toArray();
  expect(occurrences).toHaveLength(30);
  expect(occurrences[0]).toMatchObject({
    dueDate: '2026-03-07',
    title: template.title,
    notes: template.notes,
    recurrence: null,
  });
  expect(occurrences.at(-1)?.dueDate).toBe('2026-04-05');
  expect(await db.outbox.count()).toBe(30);
  expect(await db.tasks.get(template.id)).toEqual(template);

  const deleted = occurrences[0]!;
  await db.tasks.update(deleted.id, { deletedAt: timestamp });
  expect(await materializeRecurringTasks(now)).toBe(0);
  expect(await db.tasks.get(deleted.id)).toMatchObject({ deletedAt: timestamp });
  expect(await db.outbox.count()).toBe(30);
});
