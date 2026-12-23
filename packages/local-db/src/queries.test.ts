import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { journalEntrySchema, taskSchema } from '@sproutscout/shared';
import { db, newId } from './index.js';
import { gardenTasks, journalRows } from './queries.js';

beforeEach(async () => {
  await db.open();
});
afterEach(async () => {
  await db.delete();
});
const stamp = '2026-01-01T00:00:00.000Z';
const base = {
  gardenId: newId(),
  createdAt: stamp,
  updatedAt: stamp,
  deletedAt: null,
  areaId: newId(),
  plantingId: newId(),
};
it('limits recent journal reads and filters a full year by area and planting', async () => {
  const entries = Array.from({ length: 125 }, (_, i) =>
    journalEntrySchema.parse({
      ...base,
      id: newId(),
      text: String(i),
      photoIds: [],
      harvestWeightG: 5,
      date: i < 60 ? '2025-12-31' : '2026-01-01',
      createdAt: new Date(Date.parse(stamp) + i).toISOString(),
    }),
  );
  await db.journal_entries.bulkAdd([
    ...entries,
    { ...entries[0]!, id: newId(), gardenId: newId() },
    { ...entries[0]!, id: newId(), deletedAt: stamp },
  ]);
  expect(
    (await journalRows(base.gardenId, { through: '2025-12-31', limit: 3 })).map((r) => r.text),
  ).toEqual(['59', '58', '57']);
  expect(await journalRows(base.gardenId, { year: '2026', area: base.areaId })).toHaveLength(65);
  expect(
    await journalRows(base.gardenId, { year: '2025', planting: base.plantingId }),
  ).toHaveLength(60);
  expect(
    await journalRows(base.gardenId, { area: newId(), planting: base.plantingId }),
  ).toHaveLength(0);
});
it('includes overdue and unassigned work without loading other gardens or future tasks', async () => {
  const member = newId();
  const t = taskSchema.parse({
    ...base,
    id: newId(),
    title: 'Water',
    type: 'water',
    notes: null,
    dueDate: '2026-01-01',
    completedAt: null,
    completedByUserId: null,
    snoozedUntil: null,
    source: 'manual',
    ruleKey: null,
    userEdited: false,
    recurrence: null,
    assigneeUserId: null,
  });
  await db.tasks.bulkAdd([
    t,
    ...[
      { assigneeUserId: member, dueDate: '2025-12-31' },
      { dueDate: '2026-01-02' },
      { assigneeUserId: newId() },
      { gardenId: newId() },
      { completedAt: stamp },
      { deletedAt: stamp },
      { recurrence: 'FREQ=DAILY' },
    ].map((fields) => taskSchema.parse({ ...t, ...fields, id: newId() })),
  ]);
  expect(
    (await gardenTasks(base.gardenId, '2026-01-01', member)).map((t) => t.assigneeUserId),
  ).toEqual([member, null]);
  expect(await gardenTasks(base.gardenId)).toHaveLength(5);
});
