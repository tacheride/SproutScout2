import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { parseCsv } from '../dist/src/index.js';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const rootDirectory = resolve(scriptDirectory, '../../..');
const sourceDirectory = join(rootDirectory, 'data/source');
const usdaDirectory = join(sourceDirectory, 'usda-plants-2026-12-13');
const varieties = parseCsv(await readFile(join(sourceDirectory, 'varieties.csv'), 'utf8'));
const usdaRows = parseCsv(await readFile(join(usdaDirectory, 'NameUsage.tsv'), 'utf8'), '\t');
const normalizationRows = parseCsv(
  await readFile(join(scriptDirectory, '../data/family-normalizations.csv'), 'utf8'),
);
const genusNormalizations = new Map(
  normalizationRows.filter((row) => row.match_kind === 'genus').map((row) => [row.key ?? '', row]),
);
const familyNormalizations = new Map(
  normalizationRows.filter((row) => row.match_kind === 'family').map((row) => [row.key ?? '', row]),
);
const genusRows = new Map();

for (const row of usdaRows) {
  const id = row['col:ID'] ?? '';
  const parentId = row['col:parentID'] ?? '';
  const rank = row['col:rank'] ?? '';
  const scientificName = row['col:scientificName'] ?? '';
  const family = parentId.startsWith('fam:')
    ? parentId.slice('fam:'.length)
    : (row['col:family'] ?? '');
  if (
    id.startsWith('fam:') ||
    (rank !== '' && rank !== 'genus') ||
    !family ||
    !/^[A-Z][a-z-]+$/u.test(scientificName) ||
    row['col:status'] !== 'accepted'
  ) {
    continue;
  }
  genusRows.set(scientificName, {
    family,
    symbol: id,
    url: row['col:link'] ?? '',
  });
}

const genusCounts = new Map();
for (const row of varieties) {
  const match = /^([A-Z][a-z-]+)/u.exec(row.scientific_name ?? '');
  if (match?.[1]) genusCounts.set(match[1], (genusCounts.get(match[1]) ?? 0) + 1);
}

const escapeCsv = (value) => {
  const text = String(value ?? '');
  return /[,"\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const rows = [...genusCounts.entries()]
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([genus, varietyCount]) => {
    const match = genusRows.get(genus);
    const normalization =
      genusNormalizations.get(genus) ??
      (match ? familyNormalizations.get(match.family) : undefined);
    return [
      genus,
      match?.family ?? '',
      normalization?.accepted_family ?? match?.family ?? '',
      match?.symbol ?? '',
      match?.url ?? '',
      normalization?.source_url ?? match?.url ?? '',
      normalization?.source_version ?? 'USDA PLANTS 2026-12-13',
      String(varietyCount),
      match ? 'needs-owner-review' : 'unmatched',
    ];
  });
const header = [
  'genus',
  'source_family',
  'family',
  'usda_symbol',
  'usda_source_url',
  'family_source_url',
  'source_version',
  'catalog_variety_count',
  'review_status',
];
const output = [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
const outputDirectory = join(rootDirectory, 'packages/catalog/data');
await mkdir(outputDirectory, { recursive: true });
await writeFile(join(outputDirectory, 'genus-family-map.csv'), `${output}\r\n`, 'utf8');

const matched = rows.filter((row) => row[2]).length;
const varietiesMatched = rows
  .filter((row) => row[2])
  .reduce((count, row) => count + Number(row[7]), 0);
console.log(
  `Wrote ${rows.length} genera (${matched} matched; ${varietiesMatched} of ${varieties.length} varieties covered).`,
);
