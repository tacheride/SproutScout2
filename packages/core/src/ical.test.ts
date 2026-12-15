import ICAL from 'ical.js';
import { it, expect } from 'vitest';
import { buildICalendar } from './ical.js';
import type { CalendarItem } from './calendar.js';
it('round trips all-day tasks and inclusive harvest windows through ical.js', () => {
  const title = 'Pick, wash; dry\\store\n' + '🍅 été '.repeat(23);
  const items: CalendarItem[] = [
    {
      kind: 'planting',
      field: 'harvestStart',
      plantingId: 'bed',
      id: 'planting:bed:harvestStart',
      title,
      start: '2028-02-27',
      end: '2028-02-29',
      areaId: null,
    },
    {
      kind: 'task',
      taskId: 'water',
      id: 'task:water',
      title: 'Water',
      completed: false,
      start: '2027-12-31',
      end: '2027-12-31',
      areaId: null,
    },
  ];
  const parse = (ics: string) =>
    new ICAL.Component(ICAL.parse(ics))
      .getAllSubcomponents('vevent')
      .map((event) => new ICAL.Event(event));
  const data = buildICalendar(items, new Date('2027-01-01Z'));
  for (const line of data.split('\r\n'))
    expect(encodeURIComponent(line).replace(/%[\dA-F]{2}/g, 'x').length).toBeLessThanOrEqual(75);
  expect(data.endsWith('\r\n')).toBe(true);
  const events = parse(data);
  expect(events).toHaveLength(2);
  expect(events[0]!.summary).toBe(title);
  expect(events.every((e) => e.startDate.isDate && e.endDate.isDate)).toBe(true);
  expect(events.map((e) => e.endDate.toString())).toEqual(['2028-03-01', '2028-01-01']);
  expect(events.map((e) => e.uid)).toEqual(parse(buildICalendar(items)).map((e) => e.uid));
  expect(
    parse(buildICalendar([{ ...items[1]!, start: '2028-01-01', end: '2028-01-01' }]))[0]!.uid,
  ).toBe(events[1]!.uid);
});
