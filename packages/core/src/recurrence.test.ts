import { isoDateSchema, ulidSchema } from '@sproutscout/shared';
import { describe, expect, it } from 'vitest';
import { expandRecurrence, recurringTaskInstances } from './recurrence.js';

const date = (value: string) => isoDateSchema.parse(value);

describe('expandRecurrence', () => {
  it.each([
    [
      'FREQ=DAILY',
      '2026-03-07',
      '2026-03-06',
      '2026-03-10',
      ['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10'],
    ],
    [
      'RRULE:FREQ=DAILY;INTERVAL=3',
      '2026-03-01',
      '2026-03-07',
      '2026-03-15',
      ['2026-03-07', '2026-03-10', '2026-03-13'],
    ],
    [
      'FREQ=WEEKLY;BYDAY=WE,MO',
      '2026-03-03',
      '2026-03-01',
      '2026-03-11',
      ['2026-03-04', '2026-03-09', '2026-03-11'],
    ],
    ['FREQ=MONTHLY', '2026-01-31', '2026-02-01', '2026-05-31', ['2026-03-31', '2026-05-31']],
    ['FREQ=MONTHLY', '2024-01-29', '2024-02-01', '2024-03-01', ['2024-02-29']],
    ['FREQ=DAILY', '2026-03-11', '2026-03-08', '2026-03-10', []],
  ])('expands %s from %s between %s and %s', (rule, start, from, through, expected) => {
    expect(expandRecurrence(rule, date(start), date(from), date(through))).toEqual(expected);
  });

  it.each([
    'FREQ=YEARLY',
    'FREQ=DAILY;INTERVAL=0',
    'FREQ=DAILY;INTERVAL=2.5',
    'FREQ=DAILY;INTERVAL=9007199254740992',
    'FREQ=WEEKLY;BYDAY=1MO',
    'FREQ=WEEKLY',
    'FREQ=MONTHLY;COUNT=2',
    'FREQ=DAILY;FREQ=MONTHLY',
  ])('ignores the unsupported rule %s', (rule) => {
    expect(
      expandRecurrence(rule, date('2026-03-07'), date('2026-03-07'), date('2026-03-10')),
    ).toEqual([]);
  });
});

it('keys each occurrence by its template and due date across materialization windows', () => {
  const template = {
    id: '01JGFJJZ000000000000000002',
    gardenId: '01JGFJJZ000000000000000000',
    dueDate: '2026-03-01',
    source: 'manual',
    recurrence: 'FREQ=DAILY',
    deletedAt: null,
    plantingId: null,
    areaId: null,
    type: 'water',
    title: 'Water seedlings',
    notes: null,
    assigneeUserId: null,
  };
  const first = recurringTaskInstances(template, 'UTC', new Date('2026-03-01T00:00:00Z'));
  const second = recurringTaskInstances(template, 'UTC', new Date('2026-03-02T00:00:00Z'));
  const other = recurringTaskInstances(
    { ...template, id: '01JGFJJZ000000000000000003' },
    'UTC',
    new Date('2026-03-02T00:00:00Z'),
  );

  expect(first.slice(1)).toEqual(second.slice(0, -1));
  expect(first[1]!.id).toBe(ulidSchema.parse(second[0]!.id));
  expect(other[0]!.id).not.toBe(second[0]!.id);
  expect(new Set(first.map(({ id }) => id)).size).toBe(first.length);
});
