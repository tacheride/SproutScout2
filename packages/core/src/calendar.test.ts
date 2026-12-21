import { datedTaskId, withMissingOccurrences } from './recurrence.js';
import { frostCrops, evaluateFrost, frostRiskNames, frostTask } from './frost.js';
import { activeOutdoors } from './occupancy.js';
import { describe, expect, it } from 'vitest';
import {
  areaSchema,
  isoDateSchema,
  plantOverrideSchema,
  monthDaySchema,
  plantingSchema,
  taskSchema,
  ulidSchema,
} from '@sproutscout/shared';
import {
  buildBedTimeline,
  buildCalendarItems,
  calendarMonthGrid,
  calendarToday,
  gardenDayFormatter,
  scheduledTasks,
  startOfGardenDay,
  calendarWeek,
  groupCalendarDays,
} from './calendar.js';

const id = (value: number) => ulidSchema.parse(String(value).padStart(26, '0'));
const now = '2024-01-01T00:00:00.000Z';
const base = { createdAt: now, updatedAt: now, deletedAt: null };
const garden = {
  id: id(1),
  firstFallFrost: monthDaySchema.parse('10-15'),
  lastSpringFrost: monthDaySchema.parse('02-29'),
};
const area = areaSchema.parse({
  ...base,
  id: id(2),
  gardenId: garden.id,
  kind: 'bed',
  name: 'East bed',
  shape: 'rect',
  widthCm: 100,
  heightCm: 80,
  diameterCm: null,
  pointsCm: null,
  xCm: 0,
  yCm: 0,
  rotationDeg: 0,
  sun: 'full',
  notes: null,
});
const planting = plantingSchema.parse({
  ...base,
  id: id(3),
  areaId: area.id,
  plantId: 'kale',
  label: null,
  method: 'direct',
  xCm: 0,
  yCm: 0,
  regionPointsCm: null,
  regionPattern: null,
  quantity: 1,
  spacingCmOverride: null,
  sowIndoorDate: null,
  sowDate: '2023-11-15',
  transplantDate: null,
  harvestStart: '2023-12-30',
  harvestEnd: '2024-01-02',
  removeDate: '2024-01-04',
  status: 'planned',
  successionGroupId: null,
  notes: null,
});
const task = taskSchema.parse({
  ...base,
  id: id(4),
  gardenId: garden.id,
  plantingId: planting.id,
  areaId: area.id,
  type: 'water',
  title: 'Water kale',
  notes: null,
  dueDate: '2024-03-09',
  completedAt: null,
  completedByUserId: null,
  snoozedUntil: '2024-03-11T05:00:00.000Z',
  source: 'manual',
  ruleKey: null,
  userEdited: false,
  recurrence: null,
  assigneeUserId: null,
});

describe('calendar', () => {
  it('shows ranges on every intersecting day and once in the agenda across New Year', () => {
    const range = { start: '2024-01-01', end: '2024-01-04' };
    const items = buildCalendarItems({ garden, plantings: [planting], tasks: [], range });
    expect(items.map(({ title, start, end }) => [title, start, end])).toEqual([
      ['Harvest kale', '2023-12-30', '2024-01-02'],
      ['Remove kale', '2024-01-04', '2024-01-04'],
    ]);
    expect(groupCalendarDays(items, range).map(({ items }) => items.length)).toEqual([1, 1, 0, 1]);
    expect(groupCalendarDays(items, range, true).map(({ date }) => date)).toEqual([
      '2024-01-01',
      '2024-01-04',
    ]);
  });

  it('keeps full weeks in the month grid and only places February 29 in leap years', () => {
    expect(calendarWeek('2024-01-01')).toEqual({ start: '2024-01-01', end: '2024-01-07' });
    expect(calendarWeek('2023-12-31')).toEqual({ start: '2023-12-25', end: '2023-12-31' });
    expect(calendarMonthGrid('2024-02-29')).toEqual({ start: '2024-01-29', end: '2024-03-03' });
    const items = buildCalendarItems({
      garden,
      plantings: [],
      tasks: [],
      range: { start: '2023-02-01', end: '2024-03-01' },
    });
    expect(items.map(({ start }) => start)).toEqual(['2023-10-15', '2024-02-29']);
  });

  it('uses the garden timezone for today and snoozes through both DST changes without shifting due dates', () => {
    const timezone = 'America/Chicago';
    expect(calendarToday(timezone, new Date('2024-03-11T04:59:59Z'))).toBe('2024-03-10');
    expect(calendarToday(timezone, new Date('2024-03-11T05:00:00Z'))).toBe('2024-03-11');
    expect(calendarToday(timezone, new Date('2024-11-04T05:59:59Z'))).toBe('2024-11-03');
    expect(calendarToday(timezone, new Date('2024-11-04T06:00:00Z'))).toBe('2024-11-04');
    expect(groupCalendarDays([], calendarWeek('2024-03-10')).map(({ date }) => date)).toEqual([
      '2024-03-04',
      '2024-03-05',
      '2024-03-06',
      '2024-03-07',
      '2024-03-08',
      '2024-03-09',
      '2024-03-10',
    ]);
    const template = { ...task, id: id(5), recurrence: 'FREQ=DAILY' };
    const input = { garden, plantings: [], tasks: [task, template] };
    expect(buildCalendarItems(input).map(({ start }) => start)).toEqual(['2024-03-09']);
    expect(
      buildCalendarItems({ ...input, snoozeTimezone: timezone }).map(({ start }) => start),
    ).toEqual(['2024-03-11']);
  });

  it('clips bed bars to the year and gives simultaneous plantings separate lanes', () => {
    const beds = buildBedTimeline(
      [area],
      [planting, { ...planting, id: id(5), removeDate: null }],
      { start: '2024-01-01', end: '2024-12-31' },
      new Set(),
    );
    expect(
      beds[0]?.bars.map(({ start, end, lane, startDate }) => [start, end, lane, startDate]),
    ).toEqual([
      ['2024-01-01', '2024-01-02', 0, '2023-11-15'],
      ['2024-01-01', '2024-01-04', 1, '2023-11-15'],
    ]);
  });
});

it('aligns personal work with the calendar and keeps all household assignments in Plan', () => {
  const zone = 'America/Chicago',
    today = '2024-03-11';
  const day = gardenDayFormatter(zone);
  expect(startOfGardenDay(today, day)).toBe(task.snoozedUntil);
  expect(startOfGardenDay('2024-11-04', day)).toBe('2024-11-04T06:00:00.000Z');
  const tasks = [
    task,
    { ...task, id: id(6), assigneeUserId: id(7) },
    { ...task, id: id(8), snoozedUntil: null, assigneeUserId: id(9) },
    { ...task, id: id(10), completedAt: now },
    { ...task, id: id(11), deletedAt: now },
    { ...task, id: id(12), dueDate: isoDateSchema.parse('2024-03-12') },
  ];
  const personal = scheduledTasks(tasks, zone, today, id(9));
  expect(personal.map((t) => [t.status, t.date])).toEqual([
    ['overdue', '2024-03-09'],
    ['completed', '2024-03-09'],
    ['today', today],
    ['upcoming', '2024-03-12'],
  ]);
  const all = scheduledTasks(tasks, zone, today);
  expect(all.filter((t) => t.status === 'today')).toHaveLength(2);
  expect(
    buildCalendarItems({ garden, plantings: [], tasks, snoozeTimezone: zone })
      .map((i) => i.start)
      .sort(),
  ).toEqual(all.map((t) => t.date));
});

it('projects only missing occurrences and respects their assignment', () => {
  const template = { ...task, recurrence: 'FREQ=DAILY', assigneeUserId: id(9) };
  const date = isoDateSchema.parse('2024-03-10');
  const occurrence = datedTaskId(template.id, date);
  const projected = withMissingOccurrences([template], new Set(), date);
  expect(projected).toMatchObject([
    { id: occurrence, assigneeUserId: id(9), snoozedUntil: null, dueDate: date },
  ]);
  expect(withMissingOccurrences([template], new Set([occurrence]), date)).toEqual([]);
  expect(scheduledTasks(projected, 'UTC', date, id(7))).toEqual([]);
});

it('uses outdoor dates and household care values for the same nightly protection task', () => {
  const night = '2024-01-04';
  expect(activeOutdoors(planting, night, false)).toBe(true);
  expect(activeOutdoors(planting, '2024-01-05', false)).toBe(false);
  expect(activeOutdoors({ ...planting, removeDate: null }, night, true)).toBe(true);
  const catalog = [
    {
      slug: 'kale',
      commonName: 'Kale',
      category: 'cool_season',
      lifeCycle: 'annual',
      frostTolerant: true,
    },
  ];
  const override = plantOverrideSchema.parse({
    ...base,
    id: id(10),
    householdId: id(7),
    plantId: 'kale',
    field: 'frostTolerant',
    value: false,
  });
  const crops = frostCrops(garden.id, [area], [planting], catalog, [
    override,
    { ...override, id: id(11), value: true, deletedAt: now },
  ]);
  const [warning] = evaluateFrost({
    forecast: [{ night, lowC: 0 }],
    thresholdC: 0,
    plantings: crops,
  });
  const names = frostRiskNames(warning!.risks);
  expect(names).toEqual(['Kale · East bed']);
  expect(frostTask(garden.id, night, names)).toMatchObject({
    id: datedTaskId('frost:' + garden.id, isoDateSchema.parse(night)),
    ruleKey: 'frost:' + night,
    source: 'weather',
    dueDate: night,
  });
  expect(catalog[0]!.frostTolerant).toBe(true);
});
