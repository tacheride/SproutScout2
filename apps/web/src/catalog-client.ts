import {
  db,
  type Plant,
  type PlantRelation,
  validCareValue,
  type PlantOverride,
} from '@sproutscout/local-db';
import MiniSearch from 'minisearch';

export type CatalogPlant = {
  slug: string;
  kind: 'species' | 'variety';
  parentId: string | null;
  commonName: string;
  botanicalName: string | null;
  family: string | null;
  category: string;
  lifeCycle: string;
  spacingCm: number | null;
  daysToMaturity: number | null;
  sun: string;
  usdaZoneMin: string | null;
  usdaZoneMax: string | null;
  zoneCalendars?: Record<string, unknown>;
  [field: string]: unknown;
};

export type CatalogIndex = {
  version: string;
  count: number;
  plants: CatalogPlant[];
};

type Snapshot = { version: string; plants: Plant[]; relations: PlantRelation[] };
let pending: Promise<Snapshot> | undefined;
async function fetchCatalog(): Promise<Snapshot> {
  const stored = await db.catalog.get('active');
  try {
    if (stored) {
      if (!navigator.onLine) return stored;
      const response = await fetch('/api/catalog/version', { signal: AbortSignal.timeout(4000) });
      if (!response.ok || (await response.json()).version === stored.version) return stored;
    }
    const response = await fetch('/api/catalog/full');
    if (!response.ok) throw new Error('Catalog download failed');
    const snapshot: Snapshot = await response.json();
    if (
      !snapshot.version ||
      !Array.isArray(snapshot.plants) ||
      !snapshot.plants.length ||
      !Array.isArray(snapshot.relations)
    )
      throw new Error('Incomplete catalog');
    await db.catalog.put(snapshot, 'active');
    return snapshot;
  } catch (error) {
    if (stored) return stored;
    throw error;
  }
}
export function prepareCatalog() {
  pending ??= fetchCatalog().catch((error) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
export async function loadCatalogIndex(): Promise<CatalogIndex> {
  const { version, plants } = await prepareCatalog();
  return { version, count: plants.length, plants };
}
export async function loadCatalogPlant(slug: string) {
  const { version, plants, relations } = await prepareCatalog();
  const plant = plants.find((item) => item.slug === slug);
  if (!plant) throw new Error('Unknown plant');
  const names = new Map(plants.map((item) => [item.slug, item.commonName]));
  const related = relations
    .filter((row) => row.plantId === slug || row.otherPlantId === slug)
    .map((row) => {
      const target = row.plantId === slug ? row.otherPlantId : row.plantId;
      return { ...row, name: target ? (names.get(target) ?? target) : row.otherTerm };
    });
  return { version, plant, relations: related };
}

function normalize(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .trim();
}

export function createPlantSearchIndex(plants: CatalogPlant[]) {
  const bySlug = new Map(plants.map((plant) => [plant.slug, plant]));
  const index = new MiniSearch<{
    slug: string;
    commonName: string;
    botanicalName: string;
    family: string;
    category: string;
  }>({
    idField: 'slug',
    fields: ['commonName', 'botanicalName', 'family', 'category'],
    storeFields: ['slug'],
    extractField: (document, fieldName) => {
      const value = document[fieldName as keyof typeof document];
      return typeof value === 'string' ? normalize(value.replaceAll('_', ' ')) : '';
    },
    searchOptions: { boost: { commonName: 4, botanicalName: 2 }, prefix: true, fuzzy: 0.2 },
  });
  index.addAll(
    plants.map((plant) => ({
      slug: plant.slug,
      commonName: plant.commonName,
      botanicalName: plant.botanicalName ?? '',
      family: plant.family ?? '',
      category: plant.category,
    })),
  );
  return (query: string): CatalogPlant[] => {
    if (!normalize(query)) return plants;
    return index
      .search(normalize(query), { prefix: true, fuzzy: 0.2 })
      .map((result) => bySlug.get(String(result.id)))
      .filter((plant): plant is CatalogPlant => plant !== undefined);
  };
}

export function categoryLabel(category: string): string {
  return category
    .split(/[_-]/u)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function formatSpacing(spacingCm: number | null): string {
  if (spacingCm === null) return 'Spacing not listed';
  const inches = spacingCm / 2.54;
  return `${Number.isInteger(inches) ? inches : inches.toFixed(1)} in spacing`;
}

export function fitsUsdaZone(plant: CatalogPlant, zone: number): boolean {
  if (plant.zoneCalendars && String(zone) in plant.zoneCalendars) return true;
  if (plant.lifeCycle !== 'perennial') return false;
  const minimum = plant.usdaZoneMin === null ? null : Number.parseInt(plant.usdaZoneMin, 10);
  const maximum = plant.usdaZoneMax === null ? null : Number.parseInt(plant.usdaZoneMax, 10);
  return minimum !== null && maximum !== null && zone >= minimum && zone <= maximum;
}

export function resolvePlants(plants: CatalogPlant[], rows: PlantOverride[] = []) {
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
export function missingPlacement(plant: CatalogPlant) {
  return (['spacingCm', 'daysToMaturity'] as const).filter((field) => (plant[field] ?? 0) <= 0);
}
