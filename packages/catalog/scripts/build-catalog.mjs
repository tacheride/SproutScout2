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

const inputs = {
  includeSeedFacts: true,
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
};
let catalog = normalizeCatalog(inputs);
if (process.argv.includes('--private-seeds')) {
  const { reviewSeeds } = await import('./review-seeds.mjs');
  const { parseCsv } = await import('../dist/src/index.js');
  const source = await readFile(join(rootDirectory, 'docs/ST_data/seedtime_seeds_enriched.json'));
  const hash = createHash('sha256').update(source).digest('hex');
  if (hash !== 'a103bb4fca9e4bef0e30d63bee62a905c5ce4b5234a5740c34680f8bb80128fe')
    throw new Error('Seed snapshot changed. Review the new input before importing.');
  const review = reviewSeeds(
    JSON.parse(source.toString('utf8')),
    catalog.plants,
    parseCsv(varietiesCsv),
  );
  // Pin the accepted identities AND values, so a catalog rename or a newly filled
  // gap cannot silently redirect a product to a different plant.
  const privateFactsJson = JSON.stringify(review.facts);
  const acceptedHash = createHash('sha256').update(privateFactsJson).digest('hex');
  if (acceptedHash !== 'c04b3972b543df442a2cac45a764e9285db056b97e36e296af902eb3dd09a864')
    throw new Error(
      'Private additions changed. Review identities and protected fields before rebuilding.',
    );
  catalog = normalizeCatalog({ ...inputs, privateFactsJson });
  await writeFile(
    join(rootDirectory, 'docs/ST_data/local-review.json'),
    JSON.stringify({ hash, ...review }, null, 2) + '\n',
  );
  console.log('Private catalog additions:', review.facts.length);
}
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
