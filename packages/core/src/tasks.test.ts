import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDateSchema, monthDaySchema, taskSchema, ulidSchema } from '@sproutscout/shared';
import type { Task } from '@sproutscout/shared';
import { generateTasks } from './index.js';
import type { GeneratedTaskCreate, GeneratedTaskDiff, GenerateTasksInput } from './index.js';

const date = (value: string) => isoDateSchema.parse(value);
const id = (value: number) => ulidSchema.parse(String(value).padStart(26, '0'));
const now = '2024-01-01T00:00:00.000Z';

const direct: GenerateTasksInput = {
  planting: {
    id: id(1),
    areaId: id(2),
    method: 'direct',
    sowIndoorDate: null,
    sowDate: date('2024-03-09'),
    transplantDate: null,
    harvestStart: null,
    harvestEnd: date('2024-06-30'),
    removeDate: null,
    status: 'planned',
    deletedAt: null,
  },
  plant: {
    commonName: 'Kale',
    lifeCycle: 'annual',
    sowIndoorWeeksBeforeFrost: 6,
    daysToMaturity: 60,
  },
  garden: { id: id(3), lastSpringFrost: monthDaySchema.parse('04-15') },
  year: 2024,
  existingTasks: [],
};

const transplant: GenerateTasksInput = {
  ...direct,
  planting: { ...direct.planting, method: 'transplant', transplantDate: date('2024-05-01') },
  plant: { ...direct.plant, commonName: 'Tomato', daysToMaturity: 70 },
};

const perennial: GenerateTasksInput = {
  ...direct,
  planting: { ...direct.planting, method: 'perennial_set' },
  plant: { ...direct.plant, commonName: 'Asparagus', lifeCycle: 'perennial' },
};

const missing: GenerateTasksInput = {
  ...transplant,
  planting: { ...transplant.planting, transplantDate: null, harvestEnd: null },
  plant: { ...transplant.plant, daysToMaturity: null, sowIndoorWeeksBeforeFrost: null },
  garden: { ...transplant.garden, lastSpringFrost: null },
};

function materialize(creates: GeneratedTaskCreate[], startId = 100): Task[] {
  return creates.map((task, index) =>
    taskSchema.parse({
      ...task,
      id: id(startId + index),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }),
  );
}

function dates(result: GeneratedTaskDiff) {
  return Object.fromEntries(result.create.map((task) => [task.ruleKey, task.dueDate]));
}

describe('generateTasks', () => {
  it.each([
    ['direct sowing', direct, { plant: '2024-03-09', harvest: '2024-05-08', clear: '2024-06-30' }],
    [
      'transplanting',
      transplant,
      {
        seed_start: '2024-03-04',
        harden_off: '2024-04-24',
        plant: '2024-05-01',
        harvest: '2024-07-10',
        clear: '2024-06-30',
      },
    ],
    [
      'setting a perennial',
      perennial,
      { plant: '2024-03-09', harvest: '2024-05-08', 'inspect:2024': '2024-04-01' },
    ],
  ] as const)('generates schema-compatible tasks for %s', (_, input, expected) => {
    const result = generateTasks(input);
    expect(dates(result)).toEqual(expected);
    expect(result.missingData).toEqual([]);
    for (const task of result.create) {
      expect(task).toMatchObject({
        gardenId: input.garden.id,
        areaId: input.planting.areaId,
        plantingId: input.planting.id,
        source: 'generated',
        completedAt: null,
        userEdited: false,
      });
      for (const metadata of ['id', 'createdAt', 'updatedAt', 'deletedAt', 'clocks']) {
        expect(task).not.toHaveProperty(metadata);
      }
    }
    expect(materialize(result.create)).toHaveLength(result.create.length);
    expect(result.create.find((task) => task.type === 'harvest')?.notes).toContain('Derived');
  });

  it('uses explicit dates first and accepts zero days to maturity', () => {
    const input: GenerateTasksInput = {
      ...transplant,
      planting: {
        ...transplant.planting,
        sowIndoorDate: date('2024-02-28'),
        harvestStart: date('2024-07-01'),
        removeDate: date('2024-08-10'),
      },
      garden: missing.garden,
      plant: { ...transplant.plant, daysToMaturity: 0 },
    };
    const existingTasks = materialize(generateTasks(transplant).create);
    const [seed, , , harvest, clear] = existingTasks;
    expect(generateTasks({ ...input, existingTasks })).toEqual({
      create: [],
      update: [
        { id: seed?.id, patch: { dueDate: '2024-02-28' } },
        { id: harvest?.id, patch: { dueDate: '2024-07-01', notes: null } },
        { id: clear?.id, patch: { dueDate: '2024-08-10' } },
      ],
      remove: [],
      missingData: [],
    });
    expect(
      dates(generateTasks({ ...input, planting: { ...input.planting, harvestStart: null } })),
    ).toHaveProperty('harvest', '2024-05-01');
  });

  it('returns actionable hints for missing inputs without guessing sow or harvest dates', () => {
    const result = generateTasks(missing);
    expect(result.create).toEqual([]);
    expect(result.missingData).toMatchObject([
      {
        ruleKey: 'seed_start',
        fields: ['sowIndoorDate', 'sowIndoorWeeksBeforeFrost', 'lastSpringFrost'],
      },
      { ruleKey: 'harden_off', fields: ['transplantDate'] },
      { ruleKey: 'plant', fields: ['transplantDate'] },
      { ruleKey: 'harvest', fields: ['harvestStart', 'transplantDate', 'daysToMaturity'] },
      { ruleKey: 'clear', fields: ['removeDate', 'harvestEnd'] },
    ]);
    for (const hint of result.missingData) expect(hint.message.trim()).not.toBe('');

    const existingTasks = materialize(generateTasks(perennial).create);
    const noFrost = generateTasks({ ...perennial, existingTasks, garden: missing.garden });
    expect(noFrost.missingData).toMatchObject([
      { ruleKey: 'inspect', fields: ['lastSpringFrost'] },
    ]);
    expect(noFrost.remove).toEqual([existingTasks.find((task) => task.type === 'inspect')?.id]);
    expect(
      generateTasks({ ...direct, plant: { ...direct.plant, lifeCycle: 'unknown' } }).missingData,
    ).toMatchObject([{ fields: ['lifeCycle'] }]);
    expect(
      dates(generateTasks({ ...direct, plant: { ...direct.plant, lifeCycle: 'biennial' } })),
    ).toEqual({ plant: '2024-03-09', harvest: '2024-05-08' });
  });

  it('uses the frost year for inspection identity and keeps other years intact', () => {
    const input = {
      ...perennial,
      garden: { ...perennial.garden, lastSpringFrost: monthDaySchema.parse('01-08') },
    };
    const existingTasks = materialize(generateTasks(input).create);
    expect(existingTasks.find((task) => task.ruleKey === 'inspect:2024')?.dueDate).toBe(
      '2023-12-25',
    );
    const nextYear = generateTasks({ ...input, year: 2025, existingTasks });
    expect(dates(nextYear)).toEqual({ 'inspect:2025': '2024-12-25' });
    expect(nextYear.update).toEqual([]);
    expect(nextYear.remove).toEqual([]);

    const allTasks = [...existingTasks, ...materialize(nextYear.create, 200)];
    expect(generateTasks({ ...input, year: 2025, existingTasks: allTasks })).toEqual({
      create: [],
      update: [],
      remove: [],
      missingData: [],
    });
    expect(
      generateTasks({ ...input, year: 2025, existingTasks: allTasks, garden: perennial.garden })
        .update,
    ).toEqual([{ id: id(200), patch: { dueDate: '2025-04-01' } }]);
  });

  it('does not normalize a leap-day frost to a different date in another year', () => {
    const garden = { ...perennial.garden, lastSpringFrost: monthDaySchema.parse('02-29') };
    expect(dates(generateTasks({ ...perennial, garden }))).toHaveProperty(
      'inspect:2024',
      '2024-02-15',
    );
    const result = generateTasks({ ...perennial, garden, year: 2025 });
    expect(dates(result)).not.toHaveProperty('inspect:2025');
    expect(result.missingData).toMatchObject([{ ruleKey: 'inspect', fields: ['lastSpringFrost'] }]);
  });

  it('leaves protected and unrelated tasks alone and patches only changed fields on owned tasks', () => {
    const [seed, hardenOff, plant, harvest, clear] = materialize(generateTasks(transplant).create);
    if (!seed || !hardenOff || !plant || !harvest || !clear)
      throw new Error('Missing fixture tasks');
    const existingTasks: Task[] = [
      { ...seed, completedAt: now },
      { ...hardenOff, userEdited: true },
      {
        ...plant,
        snoozedUntil: now,
        assigneeUserId: id(4),
        areaId: id(5),
        type: 'other',
        title: 'Old title',
      },
      { ...harvest, userEdited: true },
      { ...clear, snoozedUntil: now },
      { ...plant, id: id(200), source: 'manual' },
      { ...plant, id: id(201), source: 'weather' },
      { ...plant, id: id(202), source: 'recurring' },
      { ...plant, id: id(203), plantingId: id(6) },
      { ...plant, id: id(204), gardenId: id(7) },
      { ...plant, id: id(205), deletedAt: now },
      { ...plant, id: id(206), ruleKey: 'other' },
      { ...plant, id: id(207), ruleKey: null },
    ];
    expect(
      generateTasks({
        ...transplant,
        existingTasks,
        garden: { ...transplant.garden, lastSpringFrost: monthDaySchema.parse('04-01') },
      }).update,
    ).toEqual([{ id: plant.id, patch: { areaId: id(2), type: 'plant', title: 'Plant Tomato' } }]);
    const result = generateTasks({
      ...direct,
      planting: { ...direct.planting, harvestEnd: null },
      plant: { ...direct.plant, daysToMaturity: null },
      existingTasks,
    });
    expect(result.create).toEqual([]);
    expect(result.update).toEqual([
      {
        id: plant.id,
        patch: { areaId: id(2), type: 'plant', title: 'Plant Kale', dueDate: '2024-03-09' },
      },
    ]);
    expect(result.remove).toEqual([clear.id]);
  });

  it.each([{ status: 'removed' } as const, { deletedAt: now }])(
    'removes open managed tasks across inspection years when a planting is removed (%j)',
    (changes) => {
      const existingTasks = [
        ...materialize(generateTasks(perennial).create),
        ...materialize(generateTasks({ ...perennial, year: 2025 }).create, 200)
          .filter((task) => task.ruleKey === 'inspect:2025')
          .map((task) => ({ ...task, snoozedUntil: now })),
      ];
      expect(
        generateTasks({
          ...perennial,
          planting: { ...perennial.planting, ...changes },
          existingTasks,
        }),
      ).toEqual({
        create: [],
        update: [],
        remove: existingTasks.map((task) => task.id),
        missingData: [],
      });
    },
  );

  it('creates a replacement when the only matching task is deleted', () => {
    const existingTasks = materialize(generateTasks(direct).create).map((task) => ({
      ...task,
      deletedAt: now,
    }));
    expect(generateTasks({ ...direct, existingTasks })).toEqual(generateTasks(direct));
  });

  it('is idempotent after applying the diff over varied schedules', () => {
    const day = fc.option(
      fc
        .integer({ min: 0, max: 365 })
        .map((offset) => date(new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(0, 10))),
    );
    const schedule = fc.record({
      method: fc.constantFrom('direct', 'transplant', 'perennial_set'),
      lifeCycle: fc.constantFrom('annual', 'biennial', 'perennial', 'unknown'),
      sowIndoorDate: day,
      sowDate: day,
      transplantDate: day,
      harvestStart: day,
      harvestEnd: day,
      removeDate: day,
      daysToMaturity: fc.option(fc.integer({ min: 0, max: 180 })),
      sowIndoorWeeksBeforeFrost: fc.option(fc.integer({ min: 0, max: 12 })),
      lastSpringFrost: fc.option(day.map((value) => value && monthDaySchema.parse(value.slice(5)))),
    });
    fc.assert(
      fc.property(
        schedule,
        ({
          lifeCycle,
          daysToMaturity,
          sowIndoorWeeksBeforeFrost,
          lastSpringFrost,
          ...planting
        }) => {
          const input: GenerateTasksInput = {
            ...direct,
            planting: { ...direct.planting, ...planting },
            plant: { ...direct.plant, lifeCycle, daysToMaturity, sowIndoorWeeksBeforeFrost },
            garden: { ...direct.garden, lastSpringFrost },
          };
          const initial = generateTasks(input);
          const existingTasks = materialize(initial.create);
          expect(generateTasks({ ...input, existingTasks })).toEqual({
            create: [],
            update: [],
            remove: [],
            missingData: initial.missingData,
          });
        },
      ),
    );
  });
});
