import type { Plant, PlantRelation } from '@sproutscout/shared';
import { circleFitsInArea, type AreaShape, type Point } from './geometry.js';
import { overlaps, type Interval } from './occupancy.js';

export type Facts = Pick<
  Plant,
  'slug' | 'commonName' | 'botanicalName' | 'family' | 'spacingCm' | 'daysToMaturity'
> & { category: string };
export type Neighbor = { id: string; plant: Facts; point: Point; interval: Interval | null };
export type Match = { id: string; name: string; reason: string | null };
export type RelationIndex = Map<string, PlantRelation[]>;
export function indexRelations(rows: PlantRelation[]) {
  const result: RelationIndex = new Map();
  for (const relation of rows) {
    const list = result.get(relation.plantId) ?? [];
    list.push(relation);
    result.set(relation.plantId, list);
  }
  return result;
}
const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
function matches(row: PlantRelation, other: Facts) {
  if (row.otherPlantId) return row.otherPlantId === other.slug;
  const term = normalize(row.otherTerm ?? '');
  return (
    term !== '' &&
    [other.slug, other.commonName, other.botanicalName, other.family, other.category].some(
      (name) => name && (' ' + normalize(name) + ' ').includes(' ' + term + ' '),
    )
  );
}
export function relationBetween(a: Facts, b: Facts, index: RelationIndex) {
  let companion: PlantRelation | undefined;
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const row of index.get(from.slug) ?? []) {
      if (matches(row, to)) {
        if (row.relation === 'antagonist') return row;
        companion ??= row;
      }
    }
  }
  return companion;
}
// Callers pass only the history of the area being checked.
export function rotationHistory(
  plant: Facts,
  interval: Interval | null,
  others: Neighbor[],
  lookbackYears = 3,
) {
  const warnings: string[] = [];
  if (!plant.family?.trim() || plant.family.trim().toLowerCase() === 'unknown') return warnings;
  const year = Number(interval?.start.slice(0, 4));
  for (const other of others) {
    if (
      year &&
      plant.family === other.plant.family &&
      other.interval &&
      Number(other.interval.start.slice(0, 4)) < year &&
      Number(other.interval.end.slice(0, 4)) >= year - lookbackYears
    )
      warnings.push(other.id);
  }
  return warnings;
}
export function checkPlacement({
  area,
  plant,
  positionCm,
  interval,
  others,
  relations,
  harvestEnd,
}: {
  area: AreaShape;
  plant: Facts;
  positionCm: Point;
  interval: Interval | null;
  others: Neighbor[];
  relations?: RelationIndex;
  harvestEnd?: string | null;
}) {
  const missingData = new Set<string>();
  const spacingOverlaps: string[] = [],
    antagonists: Match[] = [],
    companions: Match[] = [];
  const radius = (plant.spacingCm ?? 0) / 2;
  const outOfBounds = !circleFitsInArea(area, positionCm, radius);
  if (!radius) missingData.add('spacingCm');
  if (!interval) missingData.add('dates');
  if (!plant.daysToMaturity && !harvestEnd && !interval) missingData.add('daysToMaturity');
  const rotationWarnings = rotationHistory(plant, interval, others);
  for (const other of others) {
    if (!overlaps(interval, other.interval)) continue;
    if (!other.interval) missingData.add('neighborDates');
    const d = Math.hypot(positionCm.x - other.point.x, positionCm.y - other.point.y);
    if (other.plant.spacingCm === null) missingData.add('neighborSpacing');
    else if (radius && d < radius + other.plant.spacingCm / 2 - 1) spacingOverlaps.push(other.id);
    if (d > 66 || !relations) continue;
    const row = relationBetween(plant, other.plant, relations);
    if (row)
      (row.relation === 'antagonist' ? antagonists : companions).push({
        id: other.id,
        name: other.plant.commonName,
        reason: row.reason,
      });
  }
  return {
    valid:
      !outOfBounds &&
      radius > 0 &&
      !spacingOverlaps.length &&
      !antagonists.length &&
      !missingData.has('daysToMaturity'),
    outOfBounds,
    spacingOverlaps,
    antagonists,
    companions,
    rotationWarnings,
    missingData: [...missingData],
  };
}
export type Placement = ReturnType<typeof checkPlacement>;
