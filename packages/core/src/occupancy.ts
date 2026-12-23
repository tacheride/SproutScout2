import type { Planting } from '@sproutscout/shared';

export type Interval = { start: string; end: string };
type Dates = Pick<Planting, 'transplantDate' | 'sowDate' | 'removeDate' | 'harvestEnd'>;
export function occupancy(row: Dates): Interval | null {
  const start = row.transplantDate ?? row.sowDate,
    end = row.removeDate ?? row.harvestEnd;
  return start && end ? { start, end } : null;
}
export function overlaps(a: Interval | null, b: Interval | null) {
  return !a || !b || (a.start <= b.end && b.start <= a.end);
}
export function seasonState(row: Dates, perennial: boolean, date: string) {
  const interval = occupancy(row);
  const start = row.transplantDate ?? row.sowDate;
  const active = perennial
    ? (!start || date >= start) && (!row.removeDate || date <= row.removeDate)
    : !interval || (date >= interval.start && date <= interval.end);
  // Only dim an established plant when the gardener supplied a harvest window.
  const dormant = perennial && active && !!row.harvestEnd && date > row.harvestEnd;
  return { ghost: !active, dormant };
}

export function activeOutdoors(
  row: Dates & Pick<Planting, 'deletedAt' | 'status'>,
  day: string,
  perennial: boolean,
) {
  if (row.deletedAt || row.status === 'removed' || row.status === 'done') return false;
  const start = row.transplantDate ?? row.sowDate;
  const end = row.removeDate ?? (perennial ? null : row.harvestEnd);
  if (!start && (row.status === 'planned' || row.status === 'started')) return false;
  return (!start || start <= day) && (!end || day <= end);
}
