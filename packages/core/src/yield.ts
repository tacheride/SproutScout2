import type { JournalEntry, Planting } from '@sproutscout/shared';

export type YieldGroup = 'plant' | 'area' | 'year';

export function aggregateYield(
  entries: readonly Pick<
    JournalEntry,
    'date' | 'areaId' | 'plantingId' | 'harvestWeightG' | 'deletedAt'
  >[],
  plantings: readonly Pick<Planting, 'id' | 'plantId'>[],
  groupBy: YieldGroup,
) {
  const plants = new Map(plantings.map((p) => [p.id, p.plantId]));
  const totals = new Map<string | null, number>();
  for (const entry of entries) {
    if (entry.deletedAt || entry.harvestWeightG === null) continue;
    const key =
      groupBy === 'year'
        ? entry.date.slice(0, 4)
        : groupBy === 'area'
          ? entry.areaId
          : entry.plantingId
            ? (plants.get(entry.plantingId) ?? null)
            : null;
    totals.set(key, (totals.get(key) ?? 0) + entry.harvestWeightG);
  }
  return totals;
}
