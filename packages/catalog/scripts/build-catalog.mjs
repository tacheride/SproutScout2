import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { normalizeCatalog } from '../dist/src/index.js';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const rootDirectory = resolve(scriptDirectory, '../../..');
const sourceDirectory = join(rootDirectory, 'data/source');
const readSource = (name) => readFile(join(sourceDirectory, name), 'utf8');
const [
  varietiesCsv,
  categoriesCsv,
  plantingCalendarCsv,
  sourcesCsv,
  careOverridesCsv,
  companionPlantsCsv,
  genusFamilyMapCsv,
  coreCropsYaml,
] = await Promise.all([
  readSource('varieties.csv'),
  readSource('categories.csv'),
  readSource('planting_calendar.csv'),
  readSource('sources.csv'),
  readSource('care-overrides.csv'),
  readSource('companion_plants.csv'),
  readFile(join(rootDirectory, 'packages/catalog/data/genus-family-map.csv'), 'utf8'),
  readFile(join(rootDirectory, 'data/core-crops.yml'), 'utf8'),
]);

const catalog = normalizeCatalog({
  reviewedFactsJson: await readFile(
    join(rootDirectory, 'packages/catalog/data/reviewed-facts.json'),
    'utf8',
  ),
  varietiesCsv,
  categoriesCsv,
  plantingCalendarCsv,
  sourcesCsv,
  careOverridesCsv,
  companionPlantsCsv,
  genusFamilyMapCsv,
  coreCropsYaml,
});
const uniqueSlugs = new Set(catalog.plants.map((plant) => plant.slug));
if (uniqueSlugs.size !== catalog.plants.length) {
  throw new Error('Catalog plant slugs must be unique for search and detail routes.');
}
const serialized = JSON.stringify({ plants: catalog.plants, relations: catalog.relations });
const digest = createHash('sha256').update(serialized).digest('hex');
const version = `2026.12.15-${digest.slice(0, 12)}`;
const summaries = catalog.plants.map((plant) => ({
  slug: plant.slug,
  kind: plant.kind,
  parentId: plant.parentId,
  commonName: plant.commonName,
  botanicalName: plant.botanicalName,
  family: plant.family,
  category: plant.category,
  lifeCycle: plant.lifeCycle,
  spacingCm: plant.spacingCm,
  daysToMaturity: plant.daysToMaturity,
  sun: plant.sun,
  usdaZoneMin: plant.usdaZoneMin,
  usdaZoneMax: plant.usdaZoneMax,
  zoneCalendars: plant.zoneCalendars,
}));
const searchIndexContent = `${JSON.stringify({ version, count: summaries.length, plants: summaries })}\n`;
const searchIndexGzipBytes = gzipSync(searchIndexContent).byteLength;
const searchIndexBudgetBytes = 600 * 1024;
if (searchIndexGzipBytes > searchIndexBudgetBytes) {
  throw new Error(
    `Catalog search index gzip size ${searchIndexGzipBytes} exceeds ${searchIndexBudgetBytes} byte budget.`,
  );
}
const outputDirectory = join(rootDirectory, 'apps/web/public/catalog');
await mkdir(outputDirectory, { recursive: true });
await Promise.all([
  writeFile(
    join(outputDirectory, 'catalog.json'),
    `${JSON.stringify({ version, plants: catalog.plants, relations: catalog.relations })}\n`,
    'utf8',
  ),
  writeFile(join(outputDirectory, 'search-index.json'), searchIndexContent, 'utf8'),
]);
console.log(
  `Built catalog ${version}: ${catalog.plants.length} plants, ${catalog.relations.length} relations; search index gzip ${searchIndexGzipBytes}/${searchIndexBudgetBytes} bytes.`,
);
