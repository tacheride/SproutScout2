import { isoDateSchema } from '@sproutscout/shared';
import type { Area, Garden, Planting, Task } from '@sproutscout/shared';
import { occupancy, type Interval } from './occupancy.js';

export type PlantingDateField =
  'sowIndoorDate' | 'sowDate' | 'transplantDate' | 'harvestStart' | 'harvestEnd' | 'removeDate';

type EventDetails = Interval & { id: string; title: string; areaId: string | null };

export type CalendarItem = EventDetails &
  (
    | { kind: 'task'; taskId: string; completed: boolean }
    | { kind: 'planting'; plantingId: string; field: PlantingDateField }
    | { kind: 'frost' }
  );

export type CalendarInput = {
  garden: Pick<Garden, 'id' | 'firstFallFrost' | 'lastSpringFrost'>;
  plantings: readonly Planting[];
  tasks: readonly Task[];
  plantNames?: ReadonlyMap<string, string>;
  range?: Interval;
  snoozeTimezone?: string;
};

const dayMs = 86_400_000;

export function calendarDayDifference(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / dayMs;
}

// Stored calendar dates are civil days. UTC is only used to do arithmetic on those dates.
export function shiftCalendarDay(date: string, days: number) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

export function gardenDayFormatter(timezone: string) {
  try {
    return makeFormatter(timezone);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return makeFormatter('UTC');
  }
}
function makeFormatter(timezone: string) {
  const formatter = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (instant: Date) => {
    const parts = formatter.formatToParts(instant);
    const part = (type: string) => parts.find((entry) => entry.type === type)!.value;
    return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`;
  };
}

export function calendarToday(timezone: string, now: Date = new Date()) {
  return gardenDayFormatter(timezone)(now);
}

type DayFormatter = ReturnType<typeof gardenDayFormatter>;

export function startOfGardenDay(day: string, formatDay: DayFormatter) {
  const midnightUtc = Date.parse(day);
  let first = midnightUtc - dayMs;
  let last = midnightUtc + dayMs * 2;
  // Find the first instant on the local date, even across midnight offset changes.
  while (first < last) {
    const midpoint = Math.floor((first + last) / 2);
    if (formatDay(new Date(midpoint)) < day) first = midpoint + 1;
    else last = midpoint;
  }
  return new Date(first).toISOString();
}

// Omitting the formatter deliberately preserves original dates for iCalendar.
export function effectiveTaskDate(task: Task, formatDay?: DayFormatter) {
  const snooze = !task.completedAt && task.snoozedUntil && formatDay?.(new Date(task.snoozedUntil));
  return snooze && snooze > task.dueDate ? snooze : task.dueDate;
}

export function scheduledTasks(
  tasks: readonly Task[],
  timezone: string,
  today: string,
  member?: string,
) {
  const formatDay = gardenDayFormatter(timezone);
  return tasks
    .filter(
      (t) =>
        !t.deletedAt &&
        !t.recurrence &&
        (!member || !t.assigneeUserId || t.assigneeUserId === member),
    )
    .map((task) => {
      const date = effectiveTaskDate(task, formatDay);
      const status = task.completedAt
        ? 'completed'
        : date < today
          ? 'overdue'
          : date === today
            ? 'today'
            : 'upcoming';
      return { task, date, status } as const;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.task.title.localeCompare(b.task.title));
}

export function calendarWeek(date: string): Interval {
  const offset = (new Date(date).getUTCDay() + 6) % 7;
  const start = shiftCalendarDay(date, -offset);
  return { start, end: shiftCalendarDay(start, 6) };
}

export function calendarMonth(date: string): Interval {
  const start = `${date.slice(0, 7)}-01`;
  const next = new Date(start);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { start, end: new Date(next.getTime() - dayMs).toISOString().slice(0, 10) };
}

export function calendarYear(date: string): Interval {
  return { start: `${date.slice(0, 4)}-01-01`, end: `${date.slice(0, 4)}-12-31` };
}

export function calendarMonthGrid(date: string): Interval {
  const month = calendarMonth(date);
  return { start: calendarWeek(month.start).start, end: calendarWeek(month.end).end };
}

export function plantingCalendarName(planting: Planting, names?: ReadonlyMap<string, string>) {
  return planting.label || names?.get(planting.plantId) || planting.plantId.replaceAll('-', ' ');
}

export function occupancyStartField(planting: Planting) {
  return planting.transplantDate ? 'transplantDate' : 'sowDate';
}

export function buildCalendarItems({
  garden,
  plantings,
  tasks,
  plantNames,
  range,
  snoozeTimezone,
}: CalendarInput) {
  const items: CalendarItem[] = [];
  const add = (item: CalendarItem) => {
    if (!range || (range.start <= item.end && range.end >= item.start)) items.push(item);
  };

  const snoozeDay = snoozeTimezone ? gardenDayFormatter(snoozeTimezone) : undefined;
  for (const task of tasks) {
    if (task.deletedAt || task.recurrence || task.gardenId !== garden.id) continue;
    const completed = task.completedAt !== null;
    const date = effectiveTaskDate(task, snoozeDay);
    add({
      id: `task:${task.id}`,
      kind: 'task',
      taskId: task.id,
      title: task.title,
      areaId: task.areaId,
      start: date,
      end: date,
      completed,
    });
  }
  for (const planting of plantings) {
    if (planting.deletedAt) continue;
    const name = plantingCalendarName(planting, plantNames);
    function plantingDate(field: PlantingDateField, action: string, through?: string | null) {
      const start = planting[field];
      if (!start) return;
      add({
        id: `planting:${planting.id}:${field}`,
        kind: 'planting',
        plantingId: planting.id,
        title: `${action} ${name}`,
        areaId: planting.areaId,
        field,
        start,
        end: through && through >= start ? through : start,
      });
    }
    plantingDate('sowIndoorDate', 'Start indoors');
    plantingDate('sowDate', planting.method === 'perennial_set' ? 'Set' : 'Sow');
    plantingDate('transplantDate', 'Transplant');
    if (planting.harvestStart) plantingDate('harvestStart', 'Harvest', planting.harvestEnd);
    else plantingDate('harvestEnd', 'Finish harvesting');
    plantingDate('removeDate', 'Remove');
  }
  if (range) {
    const frostDates = [
      [garden.lastSpringFrost, 'Last spring frost', 'spring'],
      [garden.firstFallFrost, 'First fall frost', 'fall'],
    ] as const;
    for (
      let year = Number(range.start.slice(0, 4));
      year <= Number(range.end.slice(0, 4));
      year++
    ) {
      for (const [monthDay, title, season] of frostDates) {
        if (!monthDay) continue;
        const date = `${String(year).padStart(4, '0')}-${monthDay}`;
        if (isoDateSchema.safeParse(date).success) {
          add({
            id: `frost:${season}:${year}`,
            kind: 'frost',
            title,
            areaId: null,
            start: date,
            end: date,
          });
        }
      }
    }
  }
  return items.sort(
    (a, b) =>
      a.start.localeCompare(b.start) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  );
}

export type CalendarDay = { date: string; items: CalendarItem[] };

// The agenda shows each interval once. A calendar grid shows it on each occupied day.
export function groupCalendarDays(items: readonly CalendarItem[], range: Interval, agenda = false) {
  const days = new Map<string, CalendarDay>();
  const dayCount = calendarDayDifference(range.start, range.end) + 1;
  if (!agenda) {
    for (let offset = 0; offset < dayCount; offset++) {
      const date = shiftCalendarDay(range.start, offset);
      days.set(date, { date, items: [] });
    }
  }
  for (const item of items) {
    const start = item.start < range.start ? range.start : item.start;
    const end = item.end > range.end ? range.end : item.end;
    const count = calendarDayDifference(start, end) + 1;
    for (let offset = 0; offset < (agenda ? Math.min(1, count) : count); offset++) {
      const date = shiftCalendarDay(start, offset);
      const day = days.get(date) ?? { date, items: [] };
      day.items.push(item);
      days.set(date, day);
    }
  }
  const grouped = [...days.values()];
  return agenda ? grouped.sort((a, b) => a.date.localeCompare(b.date)) : grouped;
}

export function buildBedTimeline(
  areas: readonly Area[],
  plantings: readonly Planting[],
  year: Interval,
  perennials: ReadonlySet<string>,
) {
  const byArea = new Map<string, (Interval & { planting: Planting; startDate: string })[]>();
  for (const planting of plantings) {
    if (planting.deletedAt) continue;
    const startDate = planting[occupancyStartField(planting)];
    if (!startDate) continue;
    const endDate = perennials.has(planting.plantId)
      ? (planting.removeDate ?? year.end)
      : (occupancy(planting)?.end ?? year.end);
    const start = startDate < year.start ? year.start : startDate;
    const end = endDate > year.end ? year.end : endDate;
    if (end < start) continue;
    const bars = byArea.get(planting.areaId) ?? [];
    bars.push({ planting, startDate, start, end });
    byArea.set(planting.areaId, bars);
  }
  return areas
    .filter((area) => !area.deletedAt)
    .map((area) => {
      const laneEnds: string[] = [];
      const bars = (byArea.get(area.id) ?? [])
        .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
        .map((bar) => {
          const freeLane = laneEnds.findIndex((end) => end < bar.start);
          const lane = freeLane === -1 ? laneEnds.length : freeLane;
          laneEnds[lane] = bar.end;
          return { ...bar, lane };
        });
      return { area, bars, lanes: Math.max(1, laneEnds.length) };
    });
}
