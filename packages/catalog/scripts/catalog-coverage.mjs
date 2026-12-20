import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { normalizeCatalog, parseCsv } from '../dist/src/index.js';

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
const coreCropDocument = JSON.parse(coreCropsYaml);

const rawVarieties = parseCsv(varietiesCsv);
const rawOverrides = parseCsv(careOverridesCsv);
const rawSources = parseCsv(sourcesCsv);
const { plants, relations, unresolvedRelationTerms, issues } = normalizeCatalog({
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
});
const varieties = plants.filter((plant) => plant.kind === 'variety');
const fields = [
  ['botanicalName', 'Scientific name', 'scientific_name'],
  ['family', 'Family', 'USDA PLANTS + Kew WCVP + reviewed facts'],
  ['category', 'SproutScout category', 'category + growing_season'],
  ['lifeCycle', 'Life cycle', 'life_cycle'],
  ['plantHeightCm', 'Plant height', 'plant_height'],
  ['spacingCm', 'Plant spacing', 'plant_spacing'],
  ['rowSpacingCm', 'Row spacing', 'reviewed supplement'],
  ['containerFriendly', 'Container suitability', 'is_container_friendly'],
  ['daysToMaturity', 'Days to maturity', 'days_to_harvest'],
  ['daysToGermination', 'Germination days', 'days_to_germination'],
  ['plantingDepthCm', 'Seed depth', 'sowing_method'],
  ['germinationTemperatureC', 'Germination temperature', 'sowing_method'],
  ['seedingMethod', 'Seeding method', 'sowing_method'],
  ['growthHabit', 'Growth habit', 'description'],
  ['heatTolerant', 'Heat tolerance', 'explicit wording'],
  ['coldTolerant', 'Cold tolerance', 'explicit wording'],
  ['sun', 'Sun', 'sun_requirement'],
  ['sunNotes', 'Sun source detail', 'sun_requirement'],
  ['waterNeeds', 'Water needs', 'water_requirement + care-overrides.csv'],
  ['waterNotes', 'Water source detail', 'water_requirement + care-overrides.csv'],
  ['soilType', 'Soil type', 'soil_type + care-overrides.csv'],
  ['soilPh', 'Soil pH', 'soil_ph + care-overrides.csv'],
  ['frostTolerant', 'Frost tolerance', 'not supplied as a direct field'],
  ['sowIndoorWeeksBeforeFrost', 'Indoor sow timing', 'explicit sowing_method wording'],
  ['sowDirectDaysRelativeLastFrost', 'Direct sow timing', 'GardenTrack crop provenance'],
  ['transplantDaysAfterLastFrost', 'Transplant timing', 'GardenTrack crop provenance'],
  ['usdaZoneMin', 'Minimum USDA zone', 'usda_zone_min'],
  ['usdaZoneMax', 'Maximum USDA zone', 'usda_zone_max'],
  ['zoneCalendars', 'Zone calendars', 'planting_calendar.csv'],
];
const percent = (count) => `${((100 * count) / varieties.length).toFixed(1)}%`;
const tableRows = fields.map(([key, label, source]) => {
  const count = { verified: 0, source: 0, derived: 0, missing: 0 };
  for (const plant of varieties) {
    const quality = plant.quality[key] ?? 'missing';
    if (quality === 'source' || quality === 'verified' || quality === 'derived')
      count[quality] += 1;
    else count.missing += 1;
  }
  const available = varieties.length - count.missing;
  return `| ${label} | ${source} | ${available} (${percent(available)}) | ${count.verified} | ${count.source} | ${count.derived} | ${count.missing} |`;
});
const categoryCoverageRows = [...new Set(varieties.map((plant) => plant.category))]
  .sort((left, right) => left.localeCompare(right))
  .map((category) => {
    const categoryPlants = varieties.filter((plant) => plant.category === category);
    const counts = fields.map(
      ([key]) =>
        categoryPlants.filter((plant) => (plant.quality[key] ?? 'missing') !== 'missing').length,
    );
    return `| ${category} | ${categoryPlants.length} | ${counts.join(' | ')} |`;
  });

const overridesById = new Map(rawOverrides.map((row) => [row.variety_id, row]));
const overrideFillCounts = { soil_type: 0, soil_ph: 0, water_requirement: 0 };
for (const row of rawVarieties) {
  const override = overridesById.get(row.id ?? '');
  if (!override || override.variety_slug !== row.slug) continue;
  for (const field of Object.keys(overrideFillCounts)) {
    const existing = row[field] ?? '';
    const supplement = override[field] ?? '';
    if (!existing.trim() && supplement.trim() && supplement.trim().toLowerCase() !== 'null') {
      overrideFillCounts[field] += 1;
    }
  }
}
const sourceVarietyCount = new Set(rawSources.map((row) => row.variety_id)).size;
const unknownCategories = varieties.filter((plant) => plant.category === 'unknown').length;
const familyCoverage = varieties.filter((plant) => plant.family !== null).length;
const unresolvedFamilyGenera = new Set(
  varieties
    .filter((plant) => plant.family === null)
    .map((plant) => plant.botanicalName?.split(/\s+/u)[0] ?? '')
    .filter(Boolean),
);
const coreFieldCount = coreCropDocument.crops.reduce(
  (count, crop) => count + Object.keys(crop.fields).length,
  0,
);
const coreFieldCoverage = new Map();
for (const crop of coreCropDocument.crops) {
  for (const field of Object.keys(crop.fields)) {
    coreFieldCoverage.set(field, (coreFieldCoverage.get(field) ?? 0) + 1);
  }
}

const completenessFields = [
  ['botanicalName', 'data'],
  ['family', 'family'],
  ['spacingCm', 'spacing'],
  ['rowSpacingCm', 'row spacing'],
  ['daysToMaturity', 'maturity'],
  ['sun', 'sun'],
  ['waterNeeds', 'water'],
  ['frostTolerant', 'frost tolerance'],
  ['zoneCalendars', 'zone calendar'],
];
const species = plants.filter((plant) => plant.kind === 'species');
const cropRepresentation = species
  .map((parent) => {
    const children = varieties.filter((plant) => plant.parentId === parent.slug);
    const entries = children.length ? children : [parent];
    const present = Object.fromEntries(
      completenessFields.map(([field]) => [
        field,
        entries.filter((plant) => {
          const value = plant[field];
          return (
            value !== null &&
            value !== undefined &&
            value !== '' &&
            !(Array.isArray(value) && value.length === 0)
          );
        }).length,
      ]),
    );
    return { parent, entries, present, represented: children.length };
  })
  .sort(
    (left, right) =>
      right.represented - left.represented ||
      left.parent.commonName.localeCompare(right.parent.commonName),
  );
const rotationFamilies = [
  ['Solanaceae', new Set(['Solanum', 'Capsicum', 'Nicotiana', 'Physalis', 'Tomatillo'])],
  ['Brassicaceae', new Set(['Brassica', 'Raphanus', 'Sinapis', 'Eruca'])],
  [
    'Cucurbitaceae',
    new Set(['Cucurbita', 'Cucumis', 'Citrullus', 'Lagenaria', 'Luffa', 'Momordica', 'Sechium']),
  ],
  [
    'Fabaceae',
    new Set([
      'Phaseolus',
      'Pisum',
      'Vicia',
      'Lens',
      'Glycine',
      'Cicer',
      'Arachis',
      'Medicago',
      'Trifolium',
      'Chamaecrista',
    ]),
  ],
  ['Amaryllidaceae', new Set(['Allium'])],
  [
    'Apiaceae',
    new Set([
      'Daucus',
      'Apium',
      'Petroselinum',
      'Pastinaca',
      'Foeniculum',
      'Anethum',
      'Coriandrum',
    ]),
  ],
  ['Amaranthaceae', new Set(['Amaranthus', 'Beta', 'Spinacia', 'Atriplex', 'Chenopodium'])],
  [
    'Asteraceae',
    new Set([
      'Lactuca',
      'Helianthus',
      'Cichorium',
      'Cynara',
      'Calendula',
      'Tagetes',
      'Dahlia',
      'Centaurea',
    ]),
  ],
];
const familyAudit = rotationFamilies.map(([family, genera]) => {
  const relevant = varieties.filter((plant) =>
    genera.has(plant.botanicalName?.split(/\s+/u)[0] ?? ''),
  );
  const missing = relevant.filter((plant) => plant.family !== family);
  return { family, total: relevant.length, mapped: relevant.length - missing.length, missing };
});

const coreReview = coreCropDocument.crops
  .map(
    (crop) =>
      '| ' +
      crop.commonName +
      ' | ' +
      [
        'spacingCm',
        'daysToMaturity',
        'sun',
        'waterNeeds',
        'frostTolerant',
        'family',
        'zoneCalendars',
      ]
        .map((field) => (crop.fields[field] ? '✓' : '—'))
        .join(' | ') +
      ' |',
  )
  .join('\n');
const report = `# Plant catalog coverage

Generated from the owner-supplied snapshot, GardenTrack core crops and reviewed facts on ${new Date().toISOString().slice(0, 10)}.
This report describes SproutScout's normalized fields, not every column in the
source CSVs. Source text is not treated as fact unless it maps unambiguously.

## Snapshot

- Variety records: ${rawVarieties.length}
- Normalized variety records: ${varieties.length}
- Generated species parent records: ${plants.length - varieties.length}
- Calendar rows: ${parseCsv(plantingCalendarCsv).length}
- Companion rows: ${parseCsv(companionPlantsCsv).length}; normalized relations: ${relations.length}
- Unresolved companion terms: ${unresolvedRelationTerms.length} unique names
- Citation rows: ${rawSources.length}; varieties with at least one citation: ${sourceVarietyCount}
- Care override rows: ${rawOverrides.length}
- Core crop supplements: ${coreCropDocument.crops.length}; fields with two or more source URLs: ${coreFieldCount}
- Core-only catalog entries added where no exact taxonomy match existed: ${plants.filter((plant) => plant.slug.startsWith('core-')).length}
- Family coverage including individually reviewed citations: ${familyCoverage} varieties; ${unresolvedFamilyGenera.size} genera remain unmatched
- Categories mapped to unknown pending better evidence: ${unknownCategories}
- Family audit of required rotation groups: ${familyAudit.map(({ family, mapped, total }) => `${family} ${mapped}/${total}`).join('; ')}
- Upstream release/commit ID: not included in the supplied folder; see the checksums in \`data/source/SHA256SUMS\`.

The supplied upstream README describes \`nutrition.csv\`, but that file was not
present in the provided folder. No nutrition records are assumed.

## SproutScout field coverage

Percentages use ${varieties.length} source variety rows. “Source” means a value
was present in a source field or its cited care supplement. “Derived” means a
transparent normalization such as an explicit numeric range midpoint. Inputs include
the cited additions in \`packages/catalog/data/reviewed-facts.json\` where primary inputs were missing.

| Field | Input | Present | Verified | Source | Derived | Missing |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
${tableRows.join('\n')}

## Field coverage by category

Counts show records with non-missing normalized values. Category classification
is the catalog's normalized category, including unknown where source text did
not support a safe mapping.

| Category | Records | ${fields.map(([, label]) => label).join(' | ')} |
| --- | ---: | ${fields.map(() => '---:').join(' | ')} |
${categoryCoverageRows.join('\n')}

## Existing care supplements

The core crop supplement contains ${coreFieldCount} cited field values across
${coreCropDocument.crops.length} crops. Values shown below have at least two
distinct source URLs; fields with weaker provenance remain absent.

| Core crop field | Crops with a value |
| --- | ---: |
${[...coreFieldCoverage.entries()]
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([field, count]) => `| ${field} | ${count} |`)
  .join('\n')}

Only blank source fields are filled, and care overrides must match both the
original numeric ID and slug. The number of blank fields this supplement can
fill is:

| Field | Fillable rows |
| --- | ---: |
| Soil type | ${overrideFillCounts.soil_type} |
| Soil pH | ${overrideFillCounts.soil_ph} |
| Water requirement | ${overrideFillCounts.water_requirement} |

These care overrides include a source URL per row. The loader retains those
URLs when a supplement is applied. Existing nonblank values are never replaced.

## Source comparison and recommendation

| Source | Coverage and license | Role in this catalog |
| --- | --- | --- |
| Owner-supplied Wind River Greens Plant Variety Database | 1,972 varieties; CC BY 4.0; per-variety citations retained where supplied | Keep as the primary variety catalog and preserve its field-level source wording. |
| GardenTrack plant database and provenance | 153 core crops; ${coreFieldCount.toLocaleString('en-US')} values meet the two-distinct-URL threshold; CC BY 4.0 | Use as the cited core-crop supplement for missing planning fields, retaining each field's source URLs. |
| USDA PLANTS taxonomy snapshot | CC0 | Use for genus-to-family mapping where accepted taxonomy entries are available. |
| Kew WCVP corrections | CC BY 3.0; selected family changes and synonym normalization | Apply only documented taxonomy corrections and keep the supporting page URL. |
| OpenFarm archive | No archive was present in the supplied data folder | Do not merge an uninspected copy. Reconsider if a redistributable archive is provided. |

Recommendation: retain the owner-supplied variety data as the base, use
GardenTrack only for cited per-field enrichment, and keep USDA/Kew taxonomy
references separate from horticultural-care claims. This is recorded in
docs/decisions/catalog-source-policy.md.

## Most represented home-garden crops

The supplied file contains no independent measure of home-garden popularity. This
table ranks species by the number of linked variety records in the provided
dataset (a representation proxy), then alphabetically. It does not claim these
are the 150 most popular crops in the general population. Coverage counts linked
variety rows; species without varieties use the species record itself.

| Crop | Variety records | Data | Family | Spacing | Row spacing | Maturity | Sun | Water | Frost | Zone calendar |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${cropRepresentation
  .slice(0, 150)
  .map(
    ({ parent, entries, present }) =>
      `| ${parent.commonName.replaceAll('|', '\\|')} | ${entries.length} | ${present.botanicalName}/${entries.length} | ${present.family}/${entries.length} | ${present.spacingCm}/${entries.length} | ${present.rowSpacingCm}/${entries.length} | ${present.daysToMaturity}/${entries.length} | ${present.sun}/${entries.length} | ${present.waterNeeds}/${entries.length} | ${present.frostTolerant}/${entries.length} | ${present.zoneCalendars}/${entries.length} |`,
  )
  .join('\n')}

## Core crop review list

This lists all 153 crops independently of variety counts. A check indicates
a value supported by two URLs in the generated supplement. A dash indicates
no qualifying value. Manual review of the cited publications remains open.

| Crop | Spacing | Maturity | Sun | Water | Frost | Family | Monthly windows |
| --- | --- | --- | --- | --- | --- | --- | --- |
${coreReview}

## Rotation family cross-check

Required crop groups are matched against scientific family names. Matching uses
catalog names and categories to identify relevant entries, then checks the
family from USDA PLANTS, cited Kew WCVP corrections and reviewed facts. This is a
source cross-check; no owner confirmation is represented as received.

| Family | Matched entries | Entries missing/incorrect |
| --- | ---: | ---: |
${familyAudit.map(({ family, total, mapped }) => `| ${family} | ${mapped}/${total} | ${total - mapped} |`).join('\n')}

${familyAudit.flatMap(({ family, missing }) => (missing.length ? [`### ${family} exceptions`, ...missing.slice(0, 30).map((plant) => `- ${plant.commonName} (${plant.botanicalName ?? plant.slug}): ${plant.family ?? 'family missing'}`)] : [])).join('\n') || 'All identified entries in the required groups have a matching family.'}

## Enrichment notes

- Missing plant spacing and days-to-maturity facts may be recoverable from the
  variety-specific breeder and extension citations already in \`sources.csv\`.
- Water, soil type, and pH can use those same cited care pages when the existing
  supplement does not provide a value. A supplement is accepted only when the
  source explicitly states the field.
- The source has no row-spacing or direct frost-tolerance column. Hardiness zone
  range is not converted into frost tolerance. Those values remain missing
  unless a cited source explicitly provides them.
- Indoor sow timing is extracted only when \`sowing_method\` explicitly says to
  start indoors a stated number of weeks before last frost. A stated range is
  recorded as a derived midpoint.
- Container suitability is mapped from the raw boolean when present. A blank
  source flag stays unknown; suitability is not inferred from plant size.
- Family values come from the USDA PLANTS taxonomy snapshot with cited Kew WCVP
  updates for selected taxonomy changes. Every matched genus is marked for
  owner review in \`packages/catalog/data/genus-family-map.csv\`. Additional family
  citations apply only to the explicitly reviewed plant records.
- Companion relations resolve to a plant only on a unique exact name match.
  Ambiguous or unmatched names are retained as terms and listed below.
- Core crop values are sourced from GardenTrack's CC BY 4.0 crop file and
  per-field provenance. Family requires matching GardenTrack and genus-map evidence.
  Variety spacing and maturity take precedence when present.
  Hardiness ranges are not planting windows. The core supplement has no
  two-source monthly windows, so those stay absent. Calendars use variety data. The builder requires at least two distinct source URLs
  for every included value. A pair of URLs does not establish manual review.
  One-source and uncited values are excluded. Ranges stored in SproutScout's single-number fields use a derived
  midpoint. See \`data/core-crops.yml\` for each crop and field's URLs.
- Care and agronomy values stay blank when cited sources do not substantiate
  them. See \`data/source/ATTRIBUTION.md\` for source attribution.

## Normalization issues

${issues.length === 0 ? 'No rows were skipped and no care-override ID/slug mismatches were found.' : `${issues.length} issue(s) were found:`}
${issues.map((issue) => `- ${issue}`).join('\n')}

## Unresolved companion names

| Name | Rows |
| --- | ---: |
${
  unresolvedRelationTerms
    .slice(0, 100)
    .map(({ term, count }) => `| ${term.replaceAll('|', '\\|')} | ${count} |`)
    .join('\n') || '| None | 0 |'
}
${unresolvedRelationTerms.length > 100 ? `\nShowing the 100 most frequent of ${unresolvedRelationTerms.length} unresolved names.` : ''}
`;

await writeFile(join(rootDirectory, 'docs/catalog-coverage.md'), report, 'utf8');
console.log(`Wrote docs/catalog-coverage.md for ${varieties.length} varieties.`);
