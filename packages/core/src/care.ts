import { validCareValue, type PlantOverride } from '@sproutscout/shared';

// Callers supply overrides scoped to the current household.
export function resolvePlants<T extends { slug: string }>(
  plants: readonly T[],
  rows: readonly PlantOverride[] = [],
): (T & { yours?: string[] })[] {
  const byPlant = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    if (row.deletedAt || !validCareValue(row.field, row.value)) continue;
    const values = byPlant.get(row.plantId) ?? {};
    values[row.field] = row.value;
    byPlant.set(row.plantId, values);
  }
  return plants.map((plant) => {
    const values = byPlant.get(plant.slug);
    return values ? { ...plant, ...values, yours: Object.keys(values) } : plant;
  });
}
