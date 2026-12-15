import { describe, expect, it } from 'vitest';
import {
  areaSchema,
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
