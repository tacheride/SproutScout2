import type { Planting } from '@sproutscout/shared';
import { calendarToday, shiftCalendarDay } from './calendar.js';

export type ForecastHour = { time: string; temperatureC: number | null; rainMm?: number };
type Crop = Pick<
  Planting,
  | 'id'
  | 'areaId'
  | 'status'
  | 'deletedAt'
  | 'sowDate'
  | 'transplantDate'
  | 'harvestEnd'
  | 'removeDate'
  | 'method'
> & {
  name: string;
  category: string;
  frostTolerant: boolean | null;
  perennial: boolean;
};
export type NightLow = { night: string; lowC: number };

// Group both sides of midnight under the evening when protection is needed.
export function forecastLows(hours: ForecastHour[], timezone: string, now: number) {
  const hour = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: timezone,
  });
  const lows = new Map<string, number>();
  for (const sample of hours) {
    const instant = Date.parse(sample.time);
    if (
      !Number.isFinite(instant) ||
      instant < now ||
      instant >= now + 48 * 3600000 ||
      sample.temperatureC === null ||
      !Number.isFinite(sample.temperatureC)
    )
      continue;
    const date = new Date(instant);
    const day = calendarToday(timezone, date);
    const night = Number(hour.format(date)) < 12 ? shiftCalendarDay(day, -1) : day;
    lows.set(night, Math.min(sample.temperatureC, lows.get(night) ?? Infinity));
  }
  return Array.from(lows, ([night, lowC]) => ({ night, lowC })).sort((a, b) =>
    a.night.localeCompare(b.night),
  );
}

export function evaluateFrost({
  forecast,
  plantings,
  thresholdC,
}: {
  forecast: NightLow[];
  plantings: Crop[];
  thresholdC: number;
}) {
  return forecast
    .filter(({ lowC }) => lowC <= thresholdC)
    .map(({ night, lowC }) => {
      const risks = plantings.flatMap((p) => {
        if (p.deletedAt || p.status === 'done' || p.status === 'removed') return [];
        const start = p.transplantDate ?? p.sowDate;
        const end = p.removeDate ?? (p.perennial ? null : p.harvestEnd);
        if (
          (start && start > night) ||
          (end && end < night) ||
          (!start && (p.status === 'planned' || p.status === 'started'))
        )
          return [];
        const assumed = p.frostTolerant === null && p.category === 'warm_season';
        if (p.frostTolerant !== false && !assumed) return [];
        return [{ id: p.id, areaId: p.areaId, name: p.name, assumed }];
      });
      return { night, lowC, risks };
    });
}
