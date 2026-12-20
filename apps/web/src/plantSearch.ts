import MiniSearch from 'minisearch';
import type { CatalogPlant } from './catalog-client.js';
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
    const term = normalize(query);
    if (!term) return plants;
    // Avoid a fuzzy walk of the full vocabulary when a single prefix already
    // matches. Keep fuzzy scoring across terms for mixed queries and typos.
    const direct = /^\p{L}+$/u.test(term) ? index.search(term, { fuzzy: false }) : [];
    const matches = direct.length ? direct : index.search(term);
    return matches
      .map((result) => bySlug.get(String(result.id)))
      .filter((plant): plant is CatalogPlant => plant !== undefined);
  };
}

function normalize(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .trim();
}
