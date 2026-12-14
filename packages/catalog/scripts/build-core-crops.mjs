import { parseCsv } from '../dist/src/csv.js';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const rootDirectory = resolve(scriptDirectory, '../../..');
const sourceDirectory = join(rootDirectory, 'data/source');
const cropFile = join(sourceDirectory, 'gardentrack-plant-db-2026.07.json');
const provenanceFile = join(sourceDirectory, 'gardentrack-plant-db-provenance-2026.07.json');
const [databaseText, provenanceText] = await Promise.all([
  readFile(cropFile, 'utf8'),
  readFile(provenanceFile, 'utf8'),
]);
const database = JSON.parse(databaseText);
const provenance = JSON.parse(provenanceText);

function sourceUrlsFor(cropSlug, fieldNames) {
  const cropSources = provenance.crops[cropSlug] ?? {};
  const sourceIds = [...new Set(fieldNames.flatMap((field) => cropSources[field]?.sources ?? []))];
  return [
    ...new Set(sourceIds.map((sourceId) => provenance.sources[sourceId]?.url).filter(Boolean)),
  ].sort();
}

function rangeMidpoint(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object') return null;
  if (Number.isFinite(value.min) && Number.isFinite(value.max)) {
    return (value.min + value.max) / 2;
  }
  if (Number.isFinite(value.min)) return value.min;
  if (Number.isFinite(value.max)) return value.max;
  return null;
}

function addField(
  fields,
  field,
  value,
  provenanceFields,
  { multiplier = 1, derived = false } = {},
) {
  if (value === null || value === undefined) return;
  const sourceUrls = sourceUrlsFor(currentSlug, provenanceFields);
  if (sourceUrls.length < 2) return;
  fields[field] = {
    value: typeof value === 'number' ? value * multiplier : value,
    quality: derived ? 'derived' : 'verified',
    sourceUrls,
  };
}

const inputHashes = {};
for (const [name, content] of [
  ['gardentrack-plant-db-2026.07.json', databaseText],
  ['gardentrack-plant-db-provenance-2026.07.json', provenanceText],
]) {
  inputHashes[name] = createHash('sha256').update(content).digest('hex');
}

const familyText = await readFile(
  join(rootDirectory, 'packages/catalog/data/genus-family-map.csv'),
  'utf8',
);
inputHashes['genus-family-map.csv'] = createHash('sha256').update(familyText).digest('hex');
const families = new Map(parseCsv(familyText).map((row) => [row.genus, row]));
const crops = [];
let currentSlug = '';
for (const crop of database.crops) {
  currentSlug = crop.slug;
  const fields = {};

  const taxonomy = families.get(crop.botanical.split(' ')[0]);
  if (taxonomy?.family && taxonomy.family === crop.family && taxonomy.family_source_url) {
    fields.family = {
      value: crop.family,
      quality: 'verified',
      sourceUrls: ['https://gardentrack.app/data/plant-database/', taxonomy.family_source_url],
    };
  }

  const spacing = rangeMidpoint(crop.spacing_in_row);
  if (spacing !== null)
    addField(fields, 'spacingCm', spacing, ['spacing_in_row'], { multiplier: 2.54, derived: true });
  const rowSpacing = rangeMidpoint(crop.spacing_between_rows);
  if (rowSpacing !== null)
    addField(fields, 'rowSpacingCm', rowSpacing, ['spacing_between_rows'], {
      multiplier: 2.54,
      derived: true,
    });
  const height = rangeMidpoint(crop.mature_height);
  if (height !== null)
    addField(fields, 'plantHeightCm', height, ['mature_height'], {
      multiplier: 2.54,
      derived: true,
    });

  const maturityBasis = crop.days_to_maturity?.basis;
  const maturitySeed = rangeMidpoint(
    crop.days_to_maturity?.by_basis?.seed ??
      (maturityBasis === 'seed' ? crop.days_to_maturity : null),
  );
  const maturitySeedSources = sourceUrlsFor(crop.slug, ['days_to_maturity_from_seed']);
  if (maturitySeed !== null && maturitySeedSources.length >= 2) {
    fields.daysToMaturity = {
      value: maturitySeed,
      quality: 'derived',
      sourceUrls: maturitySeedSources,
      basis: 'seed',
    };
  } else {
    const maturityTransplant = rangeMidpoint(crop.days_to_maturity?.by_basis?.transplant);
    const transplantSources = sourceUrlsFor(crop.slug, ['days_to_maturity_from_transplant']);
    if (maturityTransplant !== null && transplantSources.length >= 2) {
      fields.daysToMaturity = {
        value: maturityTransplant,
        quality: 'derived',
        sourceUrls: transplantSources,
        basis: 'transplant',
      };
    }
  }

  const sun = crop.sun === 'full_sun' ? 'full' : crop.sun === 'partial_shade' ? 'part_shade' : null;
  if (sun) addField(fields, 'sun', sun, ['sun_requirement']);
  if (['low', 'moderate', 'high'].includes(crop.water_needs)) {
    addField(fields, 'waterNeeds', crop.water_needs, ['water_needs']);
  }
  if (crop.frost_sensitivity === 'hardy' || crop.frost_sensitivity === 'very_hardy') {
    addField(fields, 'frostTolerant', true, ['frost_sensitivity']);
  } else if (crop.frost_sensitivity === 'tender') {
    addField(fields, 'frostTolerant', false, ['frost_sensitivity']);
  }

  const soilType = Array.isArray(crop.soil_texture) ? crop.soil_texture.join(', ') : null;
  if (soilType) addField(fields, 'soilType', soilType, ['soil_texture']);
  if (crop.soil_ph?.v) {
    addField(fields, 'soilPh', crop.soil_ph.v, ['soil_ph_min', 'soil_ph_max']);
  }
  const zoneMin = crop.zones?.min;
  const zoneMax = crop.zones?.max;
  if (Number.isInteger(zoneMin))
    addField(fields, 'usdaZoneMin', String(zoneMin), ['hardiness_zone_min']);
  if (Number.isInteger(zoneMax))
    addField(fields, 'usdaZoneMax', String(zoneMax), ['hardiness_zone_max']);

  const indoorWeeks = rangeMidpoint(crop.timing?.start_indoors_weeks_before_last_frost);
  if (indoorWeeks !== null) {
    addField(
      fields,
      'sowIndoorWeeksBeforeFrost',
      indoorWeeks,
      ['start_indoors_weeks_before_last_frost'],
      {
        derived:
          crop.timing.start_indoors_weeks_before_last_frost.min !==
          crop.timing.start_indoors_weeks_before_last_frost.max,
      },
    );
  }
  const directSowOffset = rangeMidpoint(crop.timing?.direct_sow_days_relative_last_frost);
  if (directSowOffset !== null) {
    addField(
      fields,
      'sowDirectDaysRelativeLastFrost',
      directSowOffset,
      ['direct_sow_days_relative_last_frost'],
      {
        derived:
          crop.timing.direct_sow_days_relative_last_frost.min !==
          crop.timing.direct_sow_days_relative_last_frost.max,
      },
    );
  }
  const transplantOffset = rangeMidpoint(crop.timing?.transplant_days_after_last_frost);
  if (transplantOffset !== null) {
    addField(
      fields,
      'transplantDaysAfterLastFrost',
      transplantOffset,
      ['transplant_days_after_last_frost'],
      {
        derived:
          crop.timing.transplant_days_after_last_frost.min !==
          crop.timing.transplant_days_after_last_frost.max,
      },
    );
  }

  const lifecycle = crop.lifecycle === 'tender_perennial' ? 'perennial' : crop.lifecycle;
  if (['annual', 'biennial', 'perennial'].includes(lifecycle)) {
    addField(fields, 'lifeCycle', lifecycle, ['lifecycle'], {
      derived: crop.lifecycle === 'tender_perennial',
    });
  }
  if (crop.category === 'herb' || crop.category === 'flower') {
    addField(fields, 'category', crop.category, ['plant_category']);
  } else if (lifecycle === 'perennial') {
    addField(fields, 'category', 'perennial', ['lifecycle'], { derived: true });
  }

  const sourceUrls = [
    ...new Set(Object.values(fields).flatMap((field) => field.sourceUrls)),
  ].sort();
  if (sourceUrls.length < 2) {
    throw new Error(`Core crop ${crop.slug} has fewer than two source URLs.`);
  }
  crops.push({
    slug: crop.slug,
    commonName: crop.display || crop.name,
    botanicalName: crop.botanical,
    sourceUrls,
    fields,
  });
}

if (crops.length !== 153) throw new Error(`Expected 153 crops; found ${crops.length}.`);
const document = {
  version: database.dataset_version,
  license: database.license,
  attribution: database.attribution,
  sourceUrl: 'https://gardentrack.app/data/plant-database/',
  provenanceUrl: 'https://gardentrack.app/data/gardentrack-plant-db-provenance.json',
  provenanceCoverage: provenance.coverage,
  minimumSourceUrlsPerCrop: 2,
  minimumSourceUrlsPerField: 2,
  omittedValues: 'Fields with fewer than two distinct cited source URLs are excluded.',
  inputHashes,
  crops,
};
const outputPath = join(rootDirectory, 'data/core-crops.yml');
await writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
console.log(`Wrote ${crops.length} core crops with at least two source URLs each.`);
