import 'fake-indexeddb/auto';
import { afterEach, expect, test } from 'vitest';
import { db, newId, applyEdits } from '@sproutscout/local-db';
import { areaSchema, type Garden, isoDateSchema, plantingSchema } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import {
  newPlan,
  growingSteps,
  movePlan,
  changeMethod,
  editStep,
  toggleStep,
  addStep,
  fromPlanting,
} from './growing.js';
import { plantingDates } from './growingTasks.js';
import { scheduleBatch, scheduleFor, addMissingTasks, type PlantingEdit } from './scheduleBatch.js';
import { change, travel } from './history.js';

const garden = {
  id: newId(),
  lastSpringFrost: '04-15',
  hardinessZone: '7a',
  timezone: 'America/Chicago',
} as Garden;
const tomato = {
  kind: 'variety',
  parentId: null,
  family: null,
  category: 'vegetable',
  sun: 'full',
  usdaZoneMin: null,
  usdaZoneMax: null,
  slug: 'cherokee-purple',
  commonName: 'Cherokee Purple',
  botanicalName: 'Solanum lycopersicum',
  lifeCycle: 'annual',
  daysToMaturity: 72,
  spacingCm: 45,
  sowIndoorWeeksBeforeFrost: 7,
  transplantDaysAfterLastFrost: 14,
  zoneCalendars: {
    7: {
      indoorSow: { start: 'February', end: 'March' },
      transplant: { start: 'April', end: 'May' },
    },
  },
} as CatalogPlant;
const plan = newPlan(tomato, garden, '2026');
const plants = new Map([[tomato.slug, tomato]]);
const areaId = newId();
afterEach(async () => {
  await db.delete();
});
test('crop and zone timing, linked and fixed dates and method changes', () => {
  const preview = growingSteps(plan, tomato, garden);
  expect(preview.error).toBe('');
  expect(preview.steps.map((s) => s.date)).toEqual([
    '2026-02-25',
    '2026-04-22',
    '2026-04-22',
    '2026-04-29',
    '2026-04-29',
    '2026-05-13',
    '2026-07-10',
    '2026-07-23',
  ]);
  const buy = changeMethod(plan, tomato, garden, 'buy');
  const later = movePlan(editStep(buy, 'bed_prep', '2026-04-20'), tomato, garden, '2026-05-06');
  const steps = growingSteps(toggleStep(later, 'harden_off'), tomato, garden).steps.filter(
    (s) => !s.skipped,
  );
  expect(steps.map((s) => s.date)).toEqual([
    '2026-04-20',
    '2026-05-06',
    '2026-05-06',
    '2026-05-20',
    '2026-07-17',
    '2026-07-30',
  ]);
  expect(growingSteps(editStep(later, 'harvest', '2026-04-10'), tomato, garden).error).toMatch(
    /precede/,
  );
});
test('no invented harvest or spacing requirement, and no transplant work for direct sow', () => {
  const crop = {
    ...tomato,
    spacingCm: null,
    daysToMaturity: null,
    sowDirectDaysRelativeLastFrost: -12,
  };
  const direct = newPlan(crop, garden, '2026');
  const { steps } = growingSteps(direct, crop, garden);
  expect(direct.start).toBe('2026-04-03');
  expect(steps.find((s) => s.key === 'harvest')?.date).toBe('');
  expect(steps.some((s) => ['harden_off', 'seed_start'].includes(s.key))).toBe(false);
});
test('zone-only opening, conflicting evidence and frost across New Year', () => {
  const zone = { ...tomato, transplantDaysAfterLastFrost: null };
  expect(newPlan(zone, garden, '2026').start).toBe('2026-04-01');
  const early = { ...garden, lastSpringFrost: '01-12' } as Garden;
  const earlyPlan = newPlan(tomato, early, '2026');
  expect(growingSteps(earlyPlan, tomato, early).error).toMatch(/confirm/);
  expect(growingSteps(earlyPlan, tomato, early).steps[0]?.date).toBe('2025-11-24');
});
test('germination windows follow indoor and direct sowing', () => {
  const crop = {
    ...tomato,
    daysToGermination: { min: 5, max: 9 },
    sowDirectDaysRelativeLastFrost: -12,
  };
  const check = (schedule: typeof plan) =>
    growingSteps(schedule, crop, garden).steps.find((step) => step.key === 'check_germination');
  const indoor = newPlan(crop, garden, '2026', 'seed');
  expect(check(indoor)).toMatchObject({ date: '2026-03-02', end: '2026-03-06' });
  expect(check(editStep(indoor, 'seed_start', '2026-03-01'))).toMatchObject({
    date: '2026-03-06',
    end: '2026-03-10',
  });
  const direct = changeMethod(indoor, crop, garden, 'direct');
  expect(check(direct)).toMatchObject({ date: '2026-04-08', end: '2026-04-12' });
  expect(check(movePlan(direct, crop, garden, '2026-04-04'))?.date).toBe('2026-04-09');
  expect(check(changeMethod(indoor, crop, garden, 'buy'))).toBeUndefined();
  expect(check(newPlan(tomato, garden, '2026'))).toBeUndefined();
});
test('germination tasks reconcile edits and skips without adding tasks to old plans', () => {
  const crop = { ...tomato, daysToGermination: { min: 5, max: 9 } };
  const saved = (schedule: typeof plan) =>
    plantingSchema.parse({
      ...plantingDates(schedule, crop, garden),
      id: newId(),
      areaId,
      plantId: crop.slug,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
      removeDate: null,
      label: null,
      xCm: 0,
      yCm: 0,
      quantity: 1,
      spacingCmOverride: null,
      regionPointsCm: null,
      regionPattern: null,
      status: 'planned',
      successionGroupId: null,
      notes: null,
    });
  const oldRow = saved(plan);
  for (const row of [oldRow, { ...oldRow, growing: null }]) {
    expect(fromPlanting(row, crop, garden).growing?.germinationDays).toBeUndefined();
    expect(scheduleFor(garden, crop, row, []).create.map((t) => t.ruleKey)).not.toContain(
      'check_germination',
    );
  }

  const row = saved(newPlan(crop, garden, '2026'));
  const { create } = scheduleFor(garden, crop, row, []);
  const task = {
    ...create.find((t) => t.ruleKey === 'check_germination')!,
    id: newId(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: null,
  };
  expect(task).toMatchObject({ type: 'inspect', dueDate: '2026-03-02' });
  const reopened = fromPlanting(row, crop, garden);
  const fixed = editStep(reopened, 'check_germination', '2026-03-07');
  const fixedRow = { ...row, ...plantingDates(fixed, crop, garden) };
  expect(scheduleFor(garden, crop, fixedRow, [task]).update).toEqual([
    expect.objectContaining({
      id: task.id,
      patch: expect.objectContaining({ dueDate: '2026-03-07' }),
    }),
  ]);
  const skippedRow = {
    ...row,
    ...plantingDates(toggleStep(fixed, 'check_germination'), crop, garden),
  };
  expect(scheduleFor(garden, crop, skippedRow, [task]).remove).toEqual([task.id]);
  expect(
    scheduleFor(garden, crop, skippedRow, [{ ...task, completedAt: row.updatedAt }]).remove,
  ).toEqual([]);
  expect(scheduleFor(garden, crop, row, [task]).create.map((t) => t.ruleKey)).not.toContain(
    'check_germination',
  );
});
test('shared prep survives fill, reopening, rescheduling, removal and undo', async () => {
  await db.open();
  await db.areas.put(
    areaSchema.parse({
      id: areaId,
      gardenId: garden.id,
      name: 'South bed',
      kind: 'bed',
      shape: 'rect',
      widthCm: 1600,
      heightCm: 120,
      xCm: 0,
      yCm: 0,
      rotationDeg: 0,
      sun: 'full',
      notes: null,
      diameterCm: null,
      pointsCm: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    }),
  );
  const p = addStep(plan, 'Tie stem', '2026-05-09');
  const edits: PlantingEdit[] = Array.from({ length: 32 }, (_, i) => ({
    id: newId(),
    table: 'plantings',
    patch: {
      ...plantingDates(p, tomato, garden),
      areaId,
      plantId: tomato.slug,
      label: null,
      xCm: i * 50,
      yCm: 30,
      quantity: 1,
      spacingCmOverride: null,
      regionPointsCm: null,
      regionPattern: null,
      removeDate: null,
      status: 'planned',
      successionGroupId: null,
      notes: null,
    },
  }));
  const apply = async (batch: PlantingEdit[]) =>
    change('change', async () => (await scheduleBatch(garden, plants, batch)).changes);
  const prep = async () =>
    (await db.tasks.toArray()).filter((t) => t.type === 'bed_prep' && !t.deletedAt);
  const generated = (result: Awaited<ReturnType<typeof scheduleBatch>>) =>
    result.changes.filter((change) => change.table === 'tasks').map((change) => change.id);
  const first = generated(await scheduleBatch(garden, plants, edits));
  expect(first.length).toBeGreaterThan(32);
  expect(new Set(first).size).toBe(first.length);
  expect(generated(await scheduleBatch(garden, plants, [...edits].reverse())).sort()).toEqual(
    [...first].sort(),
  );
  await apply(edits);
  expect(await prep()).toHaveLength(1);
  await addMissingTasks(garden, plants);
  expect(await prep()).toHaveLength(1);
  const id = edits[0]!.id;
  const tasks = async () =>
    (await db.tasks.toArray()).filter((t) => t.plantingId === id && !t.deletedAt);
  const original = await tasks();
  expect(original.filter((t) => t.ruleKey?.startsWith('care:'))).toHaveLength(5);
  const seed = original.find((t) => t.type === 'seed_start')!;
  await applyEdits([
    { table: 'tasks', id: seed.id, patch: { snoozedUntil: new Date().toISOString() } },
  ]);
  await apply([
    { id, table: 'plantings', patch: { transplantDate: isoDateSchema.parse('2026-05-06') } },
  ]);
  expect(await prep()).toHaveLength(2);
  expect((await tasks()).find((t) => t.id === seed.id)?.dueDate).toBe('2026-02-25');
  expect((await tasks()).find((t) => t.title === 'Tie stem')?.dueDate).toBe('2026-05-09');
  expect((await tasks()).find((t) => t.type === 'harvest')?.dueDate).toBe('2026-07-17');
  await apply([{ id, table: 'plantings', patch: { deletedAt: new Date().toISOString() } }]);
  expect(await prep()).toHaveLength(1);
  await travel(false);
  expect(await prep()).toHaveLength(2);
  await travel(false);
  expect(await prep()).toHaveLength(1);
  expect(await tasks()).toHaveLength(original.length);

  // Reopening the Plan must not bring a removed reminder back under a new ID.
  const harvest = (await tasks()).find((task) => task.type === 'harvest')!;
  await db.tasks.delete(harvest.id);
  const legacyId = newId();
  await db.tasks.add({ ...harvest, id: legacyId, deletedAt: '2026-02-01T00:00:00.000Z' });
  await addMissingTasks(garden, plants);
  expect((await tasks()).some((task) => task.type === 'harvest')).toBe(false);

  // An intentional reschedule can restore the rule using the previous row.
  await apply([
    { id, table: 'plantings', patch: { transplantDate: isoDateSchema.parse('2026-05-06') } },
  ]);
  expect((await tasks()).filter((task) => task.type === 'harvest')).toMatchObject([
    { id: legacyId, dueDate: '2026-07-17' },
  ]);
}, 20000);
