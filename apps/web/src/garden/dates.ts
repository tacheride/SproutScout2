import { addDays, format, parseISO, endOfMonth } from 'date-fns';
import type { Plant, PlantingMethod } from '@sproutscout/shared';
import { isoDateSchema } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';

export type Schedule = { method: PlantingMethod; start: string; end: string; source: string };
export function shiftDay(date: string, days: number) {
  return format(addDays(parseISO(date), days), 'yyyy-MM-dd');
}
function monthNumber(name: string | null | undefined) {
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
export function suggestDates(
  plant: CatalogPlant,
  zone: string | null,
  date: string,
  method: PlantingMethod,
): Schedule {
  const windows = plant.zoneCalendars?.[String(parseInt(zone ?? '', 10))] as
    Plant['zoneCalendars'][string] | undefined;
  const planting = method === 'transplant' ? windows?.transplant : windows?.directSow;
  const first = monthNumber(planting?.start),
    last = monthNumber(windows?.harvest?.end);
  const year = Number(date.slice(0, 4));
  const start = first ? year + '-' + String(first).padStart(2, '0') + '-01' : '';
  const end =
    first && last
      ? format(endOfMonth(new Date(year + Number(last < first), last - 1, 1)), 'yyyy-MM-dd')
      : '';
  const source = first
    ? 'Suggested window for zone ' +
      zone +
      ' starts in ' +
      planting?.start +
      (end ? ' and ends in ' + windows?.harvest?.end : '') +
      '. Adjust the dates to your plan.'
    : 'No planting window listed for this method and zone. Enter your date.';
  return { method, start, end, source };
}
export function planDates(plan: Schedule, plant: CatalogPlant) {
  const start = isoDateSchema.safeParse(plan.start);
  if (!start.success) return null;
  const end = isoDateSchema.safeParse(
    plan.end ||
      (plant.daysToMaturity ? shiftDay(start.data, Math.round(plant.daysToMaturity)) : null),
  );
  if (!end.success || end.data < start.data) return null;
  return { start: start.data, end: end.data };
}
