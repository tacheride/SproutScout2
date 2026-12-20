import type {
  LifeCycle,
  Plant,
  PlantCategory,
  PlantRelation,
  Quality,
  Sun,
  WaterNeeds,
} from '@sproutscout/shared';
import { parseCsv, type CsvRow } from './csv.js';
import { primarySeeds } from './seeds.js';
import { fillGaps } from './enrich.js';

export interface CatalogSourceFiles {
  varietiesCsv: string;
  categoriesCsv: string;
  plantingCalendarCsv: string;
  sourcesCsv: string;
  careOverridesCsv: string;
  companionPlantsCsv: string;
  genusFamilyMapCsv: string;
  coreCropsYaml: string;
  reviewedFactsJson?: string;
  includeSeedFacts?: boolean;
  privateFactsJson?: string;
}

export interface NormalizedCatalog {
  plants: Plant[];
  relations: PlantRelation[];
  unresolvedRelationTerms: Array<{ term: string; count: number }>;
  issues: string[];
}

const blank = (value: string | null | undefined): boolean =>
  value === undefined ||
  value === null ||
  value.trim() === '' ||
  value.trim().toLowerCase() === 'null';

function textOrNull(value: string | undefined): string | null {
  return blank(value) ? null : (value?.trim() ?? null);
}

function lifeCycleFrom(value: string | undefined): LifeCycle {
  const normalized = value?.trim().toLowerCase();
  return normalized === 'annual' || normalized === 'biennial' || normalized === 'perennial'
    ? normalized
    : 'unknown';
}

function categoryFrom(
  category: string,
  growingSeason: string,
  lifeCycle: LifeCycle,
): { value: PlantCategory; quality: Quality } {
  const key = category.trim().toLowerCase();
  if (key === 'herb') return { value: 'herb', quality: 'source' };
  if (['flower', 'rose', 'native-wildflower'].includes(key)) {
    return { value: 'flower', quality: 'source' };
  }
  if (lifeCycle === 'perennial') return { value: 'perennial', quality: 'source' };

  const season = growingSeason.toLowerCase();
  const saysWarm = /\bwarm season\b/u.test(season);
  const saysCool = /\bcool season\b/u.test(season);
  if (saysWarm !== saysCool) {
    return { value: saysWarm ? 'warm_season' : 'cool_season', quality: 'source' };
  }

  const warmCategories = new Set([
    'bean',
    'corn',
    'cucumber',
    'eggplant',
    'melon',
    'pepper',
    'squash',
    'tomato',
    'tropical',
  ]);
  const coolCategories = new Set(['allium', 'brassica', 'lettuce', 'pea', 'root-vegetable']);
  if (warmCategories.has(key)) return { value: 'warm_season', quality: 'derived' };
  if (coolCategories.has(key)) return { value: 'cool_season', quality: 'derived' };
  return { value: 'unknown', quality: 'missing' };
}

function sunFrom(value: string | undefined): { value: Sun; quality: Quality } {
  if (blank(value)) return { value: 'unknown', quality: 'missing' };
  const normalized = value?.toLowerCase() ?? '';
  const matches = [
    { value: 'full' as const, pattern: /\bfull sun\b/u },
    { value: 'part_sun' as const, pattern: /\bpart(?:ial)? sun\b/u },
    { value: 'part_shade' as const, pattern: /\bpart(?:ial)? shade\b/u },
    { value: 'shade' as const, pattern: /\bfull shade\b/u },
  ].filter(({ pattern }) => pattern.test(normalized));
  return matches.length === 1
    ? { value: matches[0]?.value ?? 'unknown', quality: 'source' }
    : { value: 'unknown', quality: 'missing' };
}

function waterFrom(value: string | undefined): { value: WaterNeeds | null; quality: Quality } {
  if (blank(value)) return { value: null, quality: 'missing' };
  const normalized = value?.trim().toLowerCase() ?? '';
  const levels = [
    { value: 'low' as const, pattern: /\blow\b/u },
    { value: 'moderate' as const, pattern: /\bmedium\b|\bmoderate\b/u },
    { value: 'high' as const, pattern: /\bhigh\b/u },
  ].filter(({ pattern }) => pattern.test(normalized));
  if (levels.length === 1) return { value: levels[0]?.value ?? null, quality: 'source' };
  if (levels.length > 1) return { value: null, quality: 'missing' };

  if (/^drought tolerant(?:$|,|;)/u.test(normalized)) {
    return { value: 'low', quality: 'derived' };
  }
  return { value: null, quality: 'missing' };
}

function parseDayRange(value: string | undefined): { value: number | null; quality: Quality } {
  if (blank(value)) return { value: null, quality: 'missing' };
  const normalized = value?.trim() ?? '';
  const range = /^(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)(?:\s+days?)?$/iu.exec(normalized);
  if (range) {
    const start = Number(range[1]);
    const end = Number(range[2]);
    return { value: (start + end) / 2, quality: 'derived' };
  }
  const single = /^(\d+(?:\.\d+)?)(?:\s+days?)?$/iu.exec(normalized);
  return single
    ? { value: Number(single[1]), quality: 'source' }
    : { value: null, quality: 'missing' };
}

function parseLengthCm(value: string | undefined): { value: number | null; quality: Quality } {
  if (blank(value)) return { value: null, quality: 'missing' };
  const match =
    /^(\d+(?:\.\d+)?)\s*(?:-|–)\s*(\d+(?:\.\d+)?)\s*(cm|centimeters?|in(?:ches)?|"|ft|feet|')\.?$|^(\d+(?:\.\d+)?)\s*(cm|centimeters?|in(?:ches)?|"|ft|feet|')\.?$/iu.exec(
      value?.trim() ?? '',
    );
  if (!match) return { value: null, quality: 'missing' };

  const isRange = match[1] !== undefined;
  const first = Number(isRange ? match[1] : match[4]);
  const second = isRange ? Number(match[2]) : first;
  const unit = (isRange ? match[3] : match[5])?.toLowerCase();
  if (!unit || !Number.isFinite(first) || !Number.isFinite(second)) {
    return { value: null, quality: 'missing' };
  }
  const multiplier =
    unit.startsWith('cm') || unit.startsWith('centimeter')
      ? 1
      : unit === 'ft' || unit === 'feet' || unit === "'"
        ? 30.48
        : 2.54;
  const valueCm = ((first + second) / 2) * multiplier;
  return { value: valueCm, quality: isRange || multiplier !== 1 ? 'derived' : 'source' };
}

function sowWeeksFrom(value: string | undefined): { value: number | null; quality: Quality } {
  if (blank(value)) return { value: null, quality: 'missing' };
  const text = value?.toLowerCase() ?? '';
  const match =
    /\bindoors?\b[^.\n]{0,100}?\b(\d+)\s*(?:-|–|to)?\s*(\d+)?\s*weeks?\b[^.\n]{0,60}?\b(?:before|prior to)\b[^.\n]{0,30}?\blast frost\b/u.exec(
      text,
    );
  if (!match) return { value: null, quality: 'missing' };
  const start = Number(match[1]);
  const end = match[2] === undefined ? start : Number(match[2]);
  return { value: (start + end) / 2, quality: start === end ? 'source' : 'derived' };
}

function binomialFrom(value: string | null | undefined): string | null {
  if (blank(value)) return null;
  const match = /^([A-Z][a-z-]+)\s+(?:×\s*)?([a-z][a-z-]+)\b/u.exec(value?.trim() ?? '');
  return match ? `${match[1]} ${match[2]}` : null;
}

function genusFrom(value: string | undefined): string | null {
  if (blank(value)) return null;
  return /^([A-Z][a-z-]+)/u.exec(value?.trim() ?? '')?.[1] ?? null;
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');
}

function rowSourceQuality(value: string | null): Quality {
  return value === null ? 'missing' : 'source';
}

function monthWindow(start: string | undefined, end: string | undefined) {
  if (blank(start) && blank(end)) return null;
  return { start: textOrNull(start), end: textOrNull(end) };
}

function normalizedTerm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();
}

interface CoreCropField {
  value: unknown;
  quality: Quality;
  sourceUrls: string[];
  basis?: 'seed' | 'transplant';
}

interface CoreCropRecord {
  slug: string;
  commonName: string;
  botanicalName: string;
  sourceUrls: string[];
  fields: Record<string, CoreCropField>;
}

function coreFieldValueMatches(field: string, value: unknown): boolean {
  if (
    [
      'plantHeightCm',
      'spacingCm',
      'rowSpacingCm',
      'daysToMaturity',
      'sowIndoorWeeksBeforeFrost',
      'sowDirectDaysRelativeLastFrost',
      'transplantDaysAfterLastFrost',
    ].includes(field)
  ) {
    return typeof value === 'number' && Number.isFinite(value);
  }
  if (['family', 'usdaZoneMin', 'usdaZoneMax', 'soilType', 'soilPh'].includes(field)) {
    return typeof value === 'string';
  }
  if (field === 'frostTolerant') return typeof value === 'boolean';
  if (field === 'sun')
    return ['full', 'part_sun', 'part_shade', 'shade', 'unknown'].includes(String(value));
  if (field === 'waterNeeds') return ['low', 'moderate', 'high'].includes(String(value));
  if (field === 'lifeCycle')
    return ['annual', 'biennial', 'perennial', 'unknown'].includes(String(value));
  if (field === 'category')
    return ['warm_season', 'cool_season', 'herb', 'flower', 'perennial', 'unknown'].includes(
      String(value),
    );
  return false;
}

function parseCoreCrops(jsonText: string): CoreCropRecord[] {
  const document = JSON.parse(jsonText) as {
    license?: string;
    minimumSourceUrlsPerCrop?: number;
    minimumSourceUrlsPerField?: number;
    crops?: CoreCropRecord[];
  };
  if (
    document.license !== 'CC BY 4.0' ||
    document.minimumSourceUrlsPerCrop !== 2 ||
    document.minimumSourceUrlsPerField !== 2 ||
    !Array.isArray(document.crops)
  ) {
    throw new Error('Core crop data has an invalid header or crop list.');
  }
  const slugs = new Set<string>();
  for (const crop of document.crops) {
    if (
      !crop.slug ||
      !crop.commonName ||
      !crop.botanicalName ||
      slugs.has(crop.slug) ||
      !Array.isArray(crop.sourceUrls) ||
      new Set(crop.sourceUrls).size < 2 ||
      !crop.sourceUrls.every((url) => /^https?:\/\//u.test(url))
    ) {
      throw new Error(`Core crop ${crop.slug || '(unnamed)'} has invalid identity or source URLs.`);
    }
    slugs.add(crop.slug);
    for (const [field, entry] of Object.entries(crop.fields)) {
      if (
        !field ||
        entry.value === undefined ||
        !coreFieldValueMatches(field, entry.value) ||
        !['verified', 'source', 'derived', 'missing'].includes(entry.quality) ||
        !Array.isArray(entry.sourceUrls) ||
        new Set(entry.sourceUrls).size < 2 ||
        !entry.sourceUrls.every((url) => /^https?:\/\//u.test(url))
      ) {
        throw new Error(`Core crop ${crop.slug} field ${field} lacks valid value provenance.`);
      }
    }
  }
  return document.crops;
}

function exactPlantAliases(plants: Plant[]): Map<string, Plant[]> {
  const aliases = new Map<string, Plant[]>();
  for (const plant of plants) {
    for (const value of [plant.slug, plant.commonName, plant.botanicalName]) {
      if (!value) continue;
      const key = normalizedTerm(value);
      if (!key) continue;
      const matches = aliases.get(key) ?? [];
      if (!matches.some((candidate) => candidate.slug === plant.slug)) {
        matches.push(plant);
        aliases.set(key, matches);
      }
    }
  }
  return aliases;
}

function normalizeRelations(
  rows: CsvRow[],
  plants: Plant[],
  varietyById: Map<string, Plant>,
  issues: string[],
): { relations: PlantRelation[]; unresolvedRelationTerms: Array<{ term: string; count: number }> } {
  const aliases = exactPlantAliases(plants);
  const relationMap = new Map<string, PlantRelation>();
  const unresolvedCounts = new Map<string, { term: string; count: number }>();
  const relationSource =
    'https://github.com/bripatch/plant-variety-database/blob/main/data/companion_plants.csv';

  for (const row of rows) {
    const plant = varietyById.get(row.variety_id ?? '');
    const term = textOrNull(row.companion_name);
    const relation =
      row.relationship === 'beneficial'
        ? 'companion'
        : row.relationship === 'harmful'
          ? 'antagonist'
          : null;
    if (!plant || !term || !relation) {
      issues.push(
        `Skipped companion row with invalid plant, name, or relation: ${JSON.stringify(row)}`,
      );
      continue;
    }

    const candidates = aliases.get(normalizedTerm(term)) ?? [];
    const speciesCandidates = candidates.filter((candidate) => candidate.kind === 'species');
    const exactPlant =
      speciesCandidates.length === 1
        ? speciesCandidates[0]
        : candidates.length === 1
          ? candidates[0]
          : undefined;
    const otherPlantId = exactPlant?.slug ?? null;
    const relationRow: PlantRelation = {
      plantId: plant.slug,
      otherPlantId,
      otherTerm: otherPlantId === null ? term : null,
      relation,
      reason: textOrNull(row.reason),
      source: relationSource,
    };
    const target = otherPlantId ?? `term:${normalizedTerm(term)}`;
    const key = `${plant.slug}|${target}|${relation}|${relationRow.reason ?? ''}`;
    if (!relationMap.has(key)) relationMap.set(key, relationRow);

    if (otherPlantId === null) {
      const normalized = normalizedTerm(term);
      const current = unresolvedCounts.get(normalized);
      if (current) current.count += 1;
      else unresolvedCounts.set(normalized, { term, count: 1 });
    }
  }

  const unresolvedRelationTerms = [...unresolvedCounts.values()].sort(
    (left, right) => right.count - left.count || left.term.localeCompare(right.term),
  );
  return { relations: [...relationMap.values()], unresolvedRelationTerms };
}

function sourceUrls(
  row: CsvRow,
  byId: Map<string, string[]>,
  extraUrls: Array<string | null> = [],
): string[] {
  const values = [...(byId.get(row.id ?? '') ?? [])];
  values.push(...extraUrls.filter((value): value is string => value !== null));
  if (row.url && row.url.trim()) values.push(row.url.trim());
  return [...new Set(values)];
}

const qualityKeys = [
  'botanicalName',
  'family',
  'category',
  'lifeCycle',
  'plantHeightCm',
  'spacingCm',
  'rowSpacingCm',
  'containerFriendly',
  'daysToMaturity',
  'sun',
  'waterNeeds',
  'soilType',
  'soilPh',
  'frostTolerant',
  'sowIndoorWeeksBeforeFrost',
  'sowDirectDaysRelativeLastFrost',
  'transplantDaysAfterLastFrost',
  'usdaZoneMin',
  'usdaZoneMax',
  'zoneCalendars',
] as const;
const coreDatasetAttributionUrl = 'https://gardentrack.app/data/plant-database/';

export function normalizeCatalog(files: CatalogSourceFiles): NormalizedCatalog {
  const varietyRows = parseCsv(files.varietiesCsv);
  const categoryRows = parseCsv(files.categoriesCsv);
  const calendarRows = parseCsv(files.plantingCalendarCsv);
  const sourceRows = parseCsv(files.sourcesCsv);
  const overrideRows = parseCsv(files.careOverridesCsv);
  const companionRows = parseCsv(files.companionPlantsCsv);
  const familyRows = parseCsv(files.genusFamilyMapCsv);
  const coreCrops = parseCoreCrops(files.coreCropsYaml);
  const familyByGenus = new Map(
    familyRows.map((row) => [
      row.genus?.trim() ?? '',
      { family: textOrNull(row.family), sourceUrl: textOrNull(row.family_source_url) },
    ]),
  );
  const categoryNames = new Map(categoryRows.map((row) => [row.slug ?? '', row.name ?? '']));
  const urlsByVariety = new Map<string, string[]>();
  for (const row of sourceRows) {
    const key = row.variety_id ?? '';
    if (!urlsByVariety.has(key)) urlsByVariety.set(key, []);
    if (row.url && row.url.trim()) urlsByVariety.get(key)?.push(row.url.trim());
  }
  const calendarsByVariety = new Map<string, CsvRow[]>();
  for (const row of calendarRows) {
    const key = row.variety_id ?? '';
    if (!calendarsByVariety.has(key)) calendarsByVariety.set(key, []);
    calendarsByVariety.get(key)?.push(row);
  }
  const overridesById = new Map(overrideRows.map((row) => [row.variety_id ?? '', row]));
  const issues: string[] = [];
  const varieties: Plant[] = [];
  const speciesTemplates = new Map<string, Plant>();
  const varietyById = new Map<string, Plant>();
  const usedVarietySlugs = new Set<string>();

  for (const row of varietyRows) {
    const id = row.id?.trim() ?? '';
    const slug = row.slug?.trim() ?? '';
    const plantSlug = usedVarietySlugs.has(slug) ? `${slug}--${id}` : slug;
    const name = row.name?.trim() ?? '';
    if (!id || !slug || !name) {
      issues.push(`Skipped variety row with missing id, slug, or name: ${JSON.stringify(row)}`);
      continue;
    }

    const lifeCycle = lifeCycleFrom(row.life_cycle);
    const category = categoryFrom(row.category ?? '', row.growing_season ?? '', lifeCycle);
    const familyInfo = familyByGenus.get(genusFrom(row.scientific_name) ?? '');
    const family = familyInfo?.family ?? null;
    const height = parseLengthCm(row.plant_height);
    const spacing = parseLengthCm(row.plant_spacing);
    const containerFlag = row.is_container_friendly?.trim().toLowerCase();
    const containerFriendly =
      containerFlag === 'true' ? true : containerFlag === 'false' ? false : null;
    const maturity = parseDayRange(row.days_to_harvest);
    const sun = sunFrom(row.sun_requirement);
    const override = overridesById.get(id);
    if (override && override.variety_slug?.trim() !== slug) {
      issues.push(`Care override ID ${id} has a slug mismatch; it was not applied.`);
    }
    const matchingOverride =
      override?.variety_slug?.trim() === slug &&
      /^https?:\/\//u.test(override.source_url?.trim() ?? '')
        ? override
        : undefined;
    if (override && !override.source_url?.trim()) issues.push('Missing care source for ' + slug);
    const hasSoilOverride = blank(row.soil_type) && !blank(matchingOverride?.soil_type);
    const hasPhOverride = blank(row.soil_ph) && !blank(matchingOverride?.soil_ph);
    const hasWaterOverride =
      blank(row.water_requirement) && !blank(matchingOverride?.water_requirement);
    const soilType =
      textOrNull(row.soil_type) ??
      (hasSoilOverride ? textOrNull(matchingOverride?.soil_type) : null);
    const soilPh =
      textOrNull(row.soil_ph) ?? (hasPhOverride ? textOrNull(matchingOverride?.soil_ph) : null);
    const water = waterFrom(row.water_requirement);
    const overrideWater = hasWaterOverride ? waterFrom(matchingOverride?.water_requirement) : null;
    const waterNeeds = water.value ?? overrideWater?.value ?? null;
    const sowWeeks = sowWeeksFrom(row.sowing_method);
    const botanicalName = textOrNull(row.scientific_name);
    const zoneCalendars: Plant['zoneCalendars'] = {};
    for (const calendar of calendarsByVariety.get(id) ?? []) {
      const zone = calendar.usda_zone?.trim();
      if (!zone) continue;
      zoneCalendars[zone] = {
        indoorSow: monthWindow(calendar.indoor_sow_start, calendar.indoor_sow_end),
        transplant: monthWindow(calendar.outdoor_transplant_start, calendar.outdoor_transplant_end),
        directSow: monthWindow(calendar.direct_sow_start, calendar.direct_sow_end),
        harvest: monthWindow(calendar.harvest_start, calendar.harvest_end),
      };
    }
    const supplementalUrl =
      hasSoilOverride || hasPhOverride || hasWaterOverride
        ? (matchingOverride?.source_url?.trim() ?? null)
        : null;
    const sources = sourceUrls(row, urlsByVariety, [
      supplementalUrl,
      familyInfo?.sourceUrl ?? null,
    ]);
    const botanicalSpecies = binomialFrom(row.scientific_name);
    const parentId = botanicalSpecies ? `species-${slugify(botanicalSpecies)}` : null;
    const categoryQuality = category.quality;
    const waterQuality =
      water.value !== null ? water.quality : (overrideWater?.quality ?? 'missing');

    const quality: Record<string, Quality> = {
      slug: 'source',
      kind: 'derived',
      parentId: parentId === null ? 'missing' : 'derived',
      commonName: 'source',
      botanicalName: rowSourceQuality(botanicalName),
      family: family === null ? 'missing' : 'source',
      category: categoryQuality,
      lifeCycle: lifeCycle === 'unknown' ? 'missing' : 'source',
      plantHeightCm: height.quality,
      spacingCm: spacing.quality,
      rowSpacingCm: 'missing',
      containerFriendly: containerFriendly === null ? 'missing' : 'source',
      daysToMaturity: maturity.quality,
      sun: sun.quality,
      sunNotes: blank(row.sun_requirement) ? 'missing' : 'source',
      waterNeeds: waterQuality,
      waterNotes: blank(row.water_requirement) && !hasWaterOverride ? 'missing' : 'source',
      soilType: soilType === null ? 'missing' : hasSoilOverride ? 'source' : 'source',
      soilPh: soilPh === null ? 'missing' : 'source',
      frostTolerant: 'missing',
      sowIndoorWeeksBeforeFrost: sowWeeks.quality,
      sowDirectDaysRelativeLastFrost: 'missing',
      transplantDaysAfterLastFrost: 'missing',
      usdaZoneMin: rowSourceQuality(textOrNull(row.usda_zone_min)),
      usdaZoneMax: rowSourceQuality(textOrNull(row.usda_zone_max)),
      zoneCalendars: Object.keys(zoneCalendars).length > 0 ? 'source' : 'missing',
      sources: sources.length > 0 ? 'source' : 'missing',
      license: 'source',
    };
    for (const key of qualityKeys) quality[key] ??= 'missing';

    const plant: Plant = {
      slug: plantSlug,
      kind: 'variety',
      parentId,
      commonName: name,
      botanicalName,
      family,
      category: category.value,
      lifeCycle,
      plantHeightCm: height.value,
      spacingCm: spacing.value,
      rowSpacingCm: null,
      containerFriendly,
      daysToMaturity: maturity.value,
      sun: sun.value,
      sunNotes: textOrNull(row.sun_requirement),
      waterNeeds,
      waterNotes:
        textOrNull(row.water_requirement) ??
        (hasWaterOverride ? textOrNull(matchingOverride?.water_requirement) : null),
      soilType,
      soilPh,
      frostTolerant: null,
      sowIndoorWeeksBeforeFrost: sowWeeks.value,
      sowDirectDaysRelativeLastFrost: null,
      transplantDaysAfterLastFrost: null,
      usdaZoneMin: textOrNull(row.usda_zone_min),
      usdaZoneMax: textOrNull(row.usda_zone_max),
      zoneCalendars,
      sources,
      fieldSources: familyInfo?.sourceUrl ? { family: [familyInfo.sourceUrl] } : {},
      license: 'CC BY 4.0',
      quality,
    };
    varieties.push(plant);
    usedVarietySlugs.add(plantSlug);
    varietyById.set(id, plant);

    if (parentId && botanicalSpecies && !speciesTemplates.has(parentId)) {
      const sourceCategoryName = categoryNames.get(row.category ?? '')?.trim() ?? '';
      const commonName = sourceCategoryName
        ? `${sourceCategoryName} (${botanicalSpecies})`
        : botanicalSpecies;
      const speciesQuality: Record<string, Quality> = {
        slug: 'derived',
        kind: 'source',
        parentId: 'missing',
        commonName: 'derived',
        botanicalName: 'derived',
        family: family === null ? 'missing' : 'source',
        category: categoryQuality,
        lifeCycle: lifeCycle === 'unknown' ? 'missing' : 'derived',
        plantHeightCm: 'missing',
        spacingCm: 'missing',
        rowSpacingCm: 'missing',
        containerFriendly: 'missing',
        daysToMaturity: 'missing',
        sun: 'missing',
        sunNotes: 'missing',
        waterNeeds: 'missing',
        waterNotes: 'missing',
        soilType: 'missing',
        soilPh: 'missing',
        frostTolerant: 'missing',
        sowIndoorWeeksBeforeFrost: 'missing',
        sowDirectDaysRelativeLastFrost: 'missing',
        transplantDaysAfterLastFrost: 'missing',
        usdaZoneMin: 'missing',
        usdaZoneMax: 'missing',
        zoneCalendars: 'missing',
        sources: 'missing',
        license: 'source',
      };
      const species: Plant = {
        ...plant,
        slug: parentId,
        kind: 'species',
        parentId: null,
        commonName,
        botanicalName: botanicalSpecies,
        plantHeightCm: null,
        spacingCm: null,
        rowSpacingCm: null,
        containerFriendly: null,
        daysToMaturity: null,
        sun: 'unknown',
        sunNotes: null,
        waterNeeds: null,
        waterNotes: null,
        soilType: null,
        soilPh: null,
        frostTolerant: null,
        sowIndoorWeeksBeforeFrost: null,
        usdaZoneMin: null,
        usdaZoneMax: null,
        zoneCalendars: {},
        sources: familyInfo?.sourceUrl ? [familyInfo.sourceUrl] : [],
        fieldSources: familyInfo?.sourceUrl ? { family: [familyInfo.sourceUrl] } : {},
        quality: speciesQuality,
      };
      speciesTemplates.set(parentId, species);
    }
  }

  const plants = [...speciesTemplates.values(), ...varieties];
  const coreGroupsByBotanical = new Map<string, CoreCropRecord[]>();
  for (const crop of coreCrops) {
    const botanical = binomialFrom(crop.botanicalName)?.toLowerCase();
    if (!botanical) continue;
    const matches = coreGroupsByBotanical.get(botanical) ?? [];
    matches.push(crop);
    coreGroupsByBotanical.set(botanical, matches);
  }

  for (const crop of coreCrops) {
    const botanical = binomialFrom(crop.botanicalName)?.toLowerCase() ?? '';
    const coreGroup = coreGroupsByBotanical.get(botanical) ?? [];
    const matchingPlants =
      coreGroup.length === 1 && botanical
        ? plants.filter((plant) => binomialFrom(plant.botanicalName)?.toLowerCase() === botanical)
        : [];
    let targets = matchingPlants;

    if (targets.length === 0) {
      const genus = genusFrom(crop.botanicalName) ?? '';
      const familyInfo = familyByGenus.get(genus);
      const quality = Object.fromEntries(qualityKeys.map((key) => [key, 'missing'])) as Record<
        string,
        Quality
      >;
      quality.slug = 'source';
      quality.kind = 'source';
      quality.parentId = 'missing';
      quality.commonName = 'source';
      quality.botanicalName = 'source';
      quality.family = familyInfo?.family ? 'source' : 'missing';
      quality.category = 'missing';
      quality.lifeCycle = 'missing';
      quality.sources = 'source';
      quality.license = 'source';
      const corePlant: Plant = {
        slug: `core-${crop.slug}`,
        kind: 'species',
        parentId: null,
        commonName: crop.commonName,
        botanicalName: crop.botanicalName,
        family: familyInfo?.family ?? null,
        category: 'unknown',
        lifeCycle: 'unknown',
        plantHeightCm: null,
        spacingCm: null,
        rowSpacingCm: null,
        containerFriendly: null,
        daysToMaturity: null,
        sun: 'unknown',
        sunNotes: null,
        waterNeeds: null,
        waterNotes: null,
        soilType: null,
        soilPh: null,
        frostTolerant: null,
        sowIndoorWeeksBeforeFrost: null,
        sowDirectDaysRelativeLastFrost: null,
        transplantDaysAfterLastFrost: null,
        usdaZoneMin: null,
        usdaZoneMax: null,
        zoneCalendars: {},
        sources: familyInfo?.sourceUrl ? [familyInfo.sourceUrl] : [],
        fieldSources: familyInfo?.sourceUrl ? { family: [familyInfo.sourceUrl] } : {},
        license: 'CC BY 4.0',
        quality,
      };
      plants.push(corePlant);
      targets = [corePlant];
    }

    for (const plant of targets) {
      for (const [field, entry] of Object.entries(crop.fields)) {
        if (!qualityKeys.includes(field as (typeof qualityKeys)[number])) {
          throw new Error(`Core crop ${crop.slug} uses unsupported plant field ${field}.`);
        }
        if (
          plant.kind === 'variety' &&
          (field === 'spacingCm' || field === 'daysToMaturity') &&
          plant[field] !== null
        )
          continue;
        (plant as unknown as Record<string, unknown>)[field] = entry.value;
        plant.quality[field] = entry.quality;
        plant.fieldSources[field] = entry.sourceUrls;
      }
      plant.sources = [
        ...new Set([...plant.sources, coreDatasetAttributionUrl, ...crop.sourceUrls]),
      ];
      plant.quality.sources = 'source';
    }
  }

  if (files.reviewedFactsJson !== undefined) fillGaps(plants, varietyById, files.reviewedFactsJson);
  if (files.includeSeedFacts)
    for (const row of varietyRows) {
      const plant = varietyById.get(row.id?.trim() ?? '');
      if (plant) primarySeeds(row, plant);
    }
  if (files.privateFactsJson !== undefined) fillGaps(plants, varietyById, files.privateFactsJson);
  const { relations, unresolvedRelationTerms } = normalizeRelations(
    companionRows,
    plants,
    varietyById,
    issues,
  );
  return { plants, relations, unresolvedRelationTerms, issues };
}
