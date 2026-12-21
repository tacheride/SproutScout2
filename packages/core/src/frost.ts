import {
  isoDateSchema,
  type Area,
  type Planting,
  type PlantOverride,
  type Task,
} from '@sproutscout/shared';
import { resolvePlants } from './care.js';
import { datedTaskId } from './recurrence.js';
import { activeOutdoors } from './occupancy.js';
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
        if (!activeOutdoors(p, night, p.perennial)) return [];
        const assumed = p.frostTolerant === null && p.category === 'warm_season';
        if (p.frostTolerant !== false && !assumed) return [];
        return [{ id: p.id, areaId: p.areaId, name: p.name, assumed }];
      });
      return { night, lowC, risks };
    });
}

export type CatalogCrop = {
  slug: string;
  commonName: string;
  category: string;
  lifeCycle: string;
  frostTolerant?: boolean | null;
};

export function frostCrops(
  gardenId: string,
  areas: readonly Area[],
  rows: readonly Planting[],
  catalog: readonly CatalogCrop[],
  overrides: readonly PlantOverride[] = [],
) {
  const names = new Map(
    areas.filter((a) => !a.deletedAt && a.gardenId === gardenId).map((a) => [a.id, a.name]),
  );
  const plants = new Map(resolvePlants(catalog, overrides).map((p) => [p.slug, p]));
  return rows.flatMap((p) => {
    const plant = plants.get(p.plantId);
    if (!plant || !names.has(p.areaId)) return [];
    return [
      {
        ...p,
        name: (p.label || plant.commonName) + ' · ' + names.get(p.areaId),
        perennial: plant.lifeCycle === 'perennial',
        category: plant.category,
        frostTolerant: typeof plant.frostTolerant === 'boolean' ? plant.frostTolerant : null,
      },
    ];
  });
}

export function frostRiskNames(risks: ReturnType<typeof evaluateFrost>[number]['risks']) {
  return [...new Set(risks.map((r) => r.name + (r.assumed ? ' (assumed)' : '')))];
}

export function frostTask(
  gardenId: Task['gardenId'],
  night: string,
  names: string[],
): Omit<Task, 'createdAt' | 'updatedAt'> {
  const date = isoDateSchema.parse(night);
  return {
    id: datedTaskId('frost:' + gardenId, date),
    deletedAt: null,
    gardenId,
    areaId: null,
    plantingId: null,
    type: 'frost_protect',
    title: 'Protect plants from frost',
    notes: 'Check the forecast before nightfall. At risk when warned: ' + names.join(', ') + '.',
    dueDate: date,
    completedAt: null,
    completedByUserId: null,
    snoozedUntil: null,
    source: 'weather',
    ruleKey: 'frost:' + night,
    userEdited: false,
    recurrence: null,
    assigneeUserId: null,
  };
}
