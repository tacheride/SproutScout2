import { addDays, format, parseISO, endOfMonth } from 'date-fns';
import type { Plant, PlantingMethod, Planting, Garden, Task } from '@sproutscout/shared';
import { isoDateSchema } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';

export type Schedule = {
  growing?: import('@sproutscout/shared').GrowingSettings;
  season?: string;
  method: PlantingMethod;
  start: string;
  end: string;
  source: string;
};
export function shiftDay(date: string, days: number) {
  return format(addDays(parseISO(date), days), 'yyyy-MM-dd');
}
export function monthNumber(name: string | null | undefined) {
  if (!name) return null;
  return (
    [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ].indexOf(name) + 1 || null
  );
}
export function zoneWindows(plant: CatalogPlant, zone: string | null) {
  return plant.zoneCalendars?.[String(parseInt(zone ?? '', 10))] as
    Plant['zoneCalendars'][string] | undefined;
}

export function monthRange(window: Plant['zoneCalendars'][string]['indoorSow'] | undefined) {
  if (!monthNumber(window?.start) || !monthNumber(window?.end)) return '';
  const first = window!.start!.slice(0, 3),
    last = window!.end!.slice(0, 3);
  return first === last ? first : first + '–' + last;
}

export function taskWindow(type: Task['type'], row: Planting, plant: CatalogPlant, garden: Garden) {
  const windows = zoneWindows(plant, garden.hardinessZone);
  if (type === 'harden_off' && row.transplantDate && row.method === 'transplant') {
    const label = (date: string) => format(parseISO(date), 'MMM d');
    return (
      'Harden off ' +
      label(shiftDay(row.transplantDate, -7)) +
      ' – ' +
      label(shiftDay(row.transplantDate, -1))
    );
  }
  const indoor = type === 'seed_start' && row.method === 'transplant';
  if ((!indoor && type !== 'plant') || row.method === 'perennial_set') return '';
  const range = monthRange(
    indoor
      ? windows?.indoorSow
      : row.method === 'transplant'
        ? windows?.transplant
        : windows?.directSow,
  );
  const label = indoor
    ? 'Start indoors'
    : row.method === 'transplant'
      ? 'Transplant'
      : 'Direct sow';
  if (range) return label + ' · Zone ' + garden.hardinessZone + ' · ' + range;
  const offset = indoor
    ? plant.sowIndoorWeeksBeforeFrost
    : row.method === 'transplant'
      ? plant.transplantDaysAfterLastFrost
      : plant.sowDirectDaysRelativeLastFrost;
  if (typeof offset !== 'number') return label;
  const unit = indoor ? 'week' : 'day';
  return (
    label +
    ' · ' +
    (offset === 0
      ? 'At last frost'
      : Math.abs(offset) +
        ' ' +
        unit +
        (Math.abs(offset) === 1 ? '' : 's') +
        (indoor || offset < 0 ? ' before' : ' after') +
        ' last frost')
  );
}

// A reminder at the opening of a published window is a fallback only.
export function indoorOpening(plant: CatalogPlant, garden: Garden, row: Planting) {
  if (
    row.method !== 'transplant' ||
    !row.transplantDate ||
    row.sowIndoorDate ||
    (garden.lastSpringFrost && typeof plant.sowIndoorWeeksBeforeFrost === 'number')
  )
    return null;
  const windows = zoneWindows(plant, garden.hardinessZone);
  const month = monthNumber(windows?.indoorSow?.start);
  if (!month) return null;
  const transplantMonth = Number(row.transplantDate.slice(5, 7));
  if (month > transplantMonth) {
    const end = monthNumber(windows?.indoorSow?.end);
    if (!end || end >= month) return null;
  }
  const year = Number(row.transplantDate.slice(0, 4)) - Number(month > transplantMonth);
  const opening = isoDateSchema.safeParse(year + '-' + String(month).padStart(2, '0') + '-01');
  return opening.success && opening.data < shiftDay(row.transplantDate, -7) ? opening.data : null;
}
export function suggestDates(
  plant: CatalogPlant,
  zone: string | null,
  date: string,
  method: PlantingMethod,
  lastFrost: string | null,
): Schedule {
  const windows = zoneWindows(plant, zone);
  const planting = method === 'transplant' ? windows?.transplant : windows?.directSow;
  const first = monthNumber(planting?.start),
    last = monthNumber(windows?.harvest?.end);
  const year = Number(date.slice(0, 4));
  const offset =
    method === 'transplant'
      ? plant.transplantDaysAfterLastFrost
      : method === 'direct'
        ? plant.sowDirectDaysRelativeLastFrost
        : null;
  const frost = isoDateSchema.safeParse(year + '-' + lastFrost);
  if (!first && typeof offset === 'number' && frost.success) {
    return {
      method,
      start: shiftDay(frost.data, Math.round(offset)),
      end: '',
      source: 'Suggested from the last spring frost and crop timing. Adjust for local conditions.',
    };
  }
  const start = first ? year + '-' + String(first).padStart(2, '0') + '-01' : '';
  const end =
    first && last
      ? format(endOfMonth(new Date(year + Number(last < first), last - 1, 1)), 'yyyy-MM-dd')
      : '';
  const source = first
    ? 'Suggested window for zone ' +
      zone +
      ' · ' +
      (monthRange(planting) || planting?.start) +
      (end ? '. Harvest through ' + windows?.harvest?.end : '') +
      '. Adjust the dates to your plan.'
    : 'No planting window listed for this method and zone. Enter your date.';
  return { method, start, end, source };
}
export function planDates(plan: Schedule, plant: CatalogPlant) {
  const start = isoDateSchema.safeParse(plan.start);
  if (!start.success) return null;
  const end = isoDateSchema.safeParse(
    plan.end ||
      (plan.growing && plan.growing.dates.harvest
        ? shiftDay(plan.growing.dates.harvest, 13)
        : null) ||
      (plant.daysToMaturity
        ? shiftDay(start.data, Math.round(plant.daysToMaturity) + (plan.growing ? 13 : 0))
        : null),
  );
  if (!end.success || end.data < start.data) return null;
  return { start: start.data, end: end.data };
}
