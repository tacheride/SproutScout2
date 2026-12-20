// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { primarySeeds } from './seeds.js';
import { fillGaps, isGap } from './enrich.js';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { plantSchema, plantRelationSchema } from '@sproutscout/shared';
import { parseCsv, normalizeCatalog } from './index.js';

const source = (file: string) => readFileSync('data/source/' + file, 'utf8');
const emptyCore = JSON.stringify({
  license: 'CC BY 4.0',
  minimumSourceUrlsPerCrop: 2,
  minimumSourceUrlsPerField: 2,
  crops: [],
});
function fixture(varietiesCsv: string) {
  return normalizeCatalog({
    varietiesCsv,
    categoriesCsv: '',
    plantingCalendarCsv: '',
    sourcesCsv: '',
    careOverridesCsv: '',
    companionPlantsCsv: '',
    genusFamilyMapCsv: '',
    coreCropsYaml: emptyCore,
  }).plants.filter((p) => p.kind === 'variety');
}
describe('source parsing', () => {
  it('accepts BOM, quoted commas, doubled quotes, CRLF and embedded lines', () => {
    expect(parseCsv('\uFEFFid,name,notes\r\n1,"Bean, ""Blue""","a\r\nb"\r\n')).toEqual([
      { id: '1', name: 'Bean, "Blue"', notes: 'a\r\nb' },
    ]);
    expect(() => parseCsv('id,name\n1,"open')).toThrow();
    expect(() => parseCsv('id,name\n1')).toThrow();
  });
  it('keeps unsupported or ambiguous values missing', () => {
    const [plant] = fixture(
      'id,name,slug,plant_spacing,days_to_harvest,sun_requirement,water_requirement\n1,Bean,bean,12,50-60,Full sun to partial shade,Low to high',
    );
    expect(plant).toMatchObject({
      spacingCm: null,
      daysToMaturity: 55,
      sun: 'unknown',
      sunNotes: 'Full sun to partial shade',
      waterNeeds: null,
      waterNotes: 'Low to high',
    });
  });
  it('does not invent facts from blank inputs', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('', '  ', 'null', 'NULL', '\t'), { minLength: 8, maxLength: 8 }),
        (values) => {
          const [plant] = fixture(
            'id,name,slug,plant_spacing,days_to_harvest,sun_requirement,water_requirement,soil_type,soil_ph,plant_height,life_cycle\n1,Bean,bean,' +
              values.join(','),
          );
          expect(plant).toMatchObject({
            spacingCm: null,
            daysToMaturity: null,
            sun: 'unknown',
            sunNotes: null,
            waterNeeds: null,
            waterNotes: null,
            soilType: null,
            soilPh: null,
            plantHeightCm: null,
            lifeCycle: 'unknown',
          });
        },
      ),
    );
  });
  it.each([
    ['2 ft', 60.96],
    ['10 in', 25.4],
    ['20 cm', 20],
    ['10-20 cm', 15],
  ] as const)('converts %s', (length, cm) => {
    expect(fixture('id,name,slug,plant_spacing\n1,Bean,bean,' + length)[0]?.spacingCm).toBeCloseTo(
      cm,
    );
  });
  it('validates each category, parent links, relations and variety precedence against the pinned files', () => {
    const varietiesCsv = source('varieties.csv'),
      categoriesCsv = source('categories.csv');
    expect(parseCsv(varietiesCsv)).toHaveLength(1972);
    const inputs = {
      varietiesCsv,
      categoriesCsv,
      plantingCalendarCsv: source('planting_calendar.csv'),
      sourcesCsv: source('sources.csv'),
      careOverridesCsv: source('care-overrides.csv'),
      companionPlantsCsv: source('companion_plants.csv'),
      genusFamilyMapCsv: readFileSync('packages/catalog/data/genus-family-map.csv', 'utf8'),
      coreCropsYaml: readFileSync('data/core-crops.yml', 'utf8'),
    };
    const baseline = normalizeCatalog(inputs);
    const digest = createHash('sha256')
      .update(JSON.stringify({ plants: baseline.plants, relations: baseline.relations }))
      .digest('hex');
    expect(digest).toBe('ea4ead4e8d3f87f5209e3592d3560857ab791f14a1e502e00a79dcdb735369ea');
    const reviewedFactsJson = readFileSync('packages/catalog/data/reviewed-facts.json', 'utf8');
    const { plants, relations, issues } = normalizeCatalog({ ...inputs, reviewedFactsJson });
    const expected = new Map(baseline.plants.map((p) => [p.slug, p]));
    for (const { slug, field, value, quality, url } of JSON.parse(reviewedFactsJson)) {
      const plant = expected.get(slug)!;
      expect([null, 'unknown', '', undefined]).toContain(plant[field as keyof typeof plant]);
      expect(plant.fieldSources[field] ?? []).toEqual([]);
      Object.assign(plant, { [field]: value });
      plant.fieldSources[field] = [url];
      plant.quality[field] = quality;
      plant.sources = [...new Set([...plant.sources, url])];
    }
    expect(plants).toEqual(baseline.plants);
    expect(relations).toEqual(baseline.relations);
    expect(issues).toEqual([]);
    const varieties = plants.filter((p) => p.kind === 'variety');
    expect(varieties).toHaveLength(1972);
    const categories = new Set(parseCsv(varietiesCsv).map((row) => row.category));
    for (const { slug } of parseCsv(categoriesCsv)) expect(categories.has(slug), slug).toBe(true);
    const byId = new Map(plants.map((plant) => [plant.slug, plant]));
    for (const plant of plants) {
      plantSchema.parse(plant);
      if (plant.parentId) expect(byId.get(plant.parentId)?.kind).toBe('species');
    }
    expect(relations).toHaveLength(21880);
    for (const row of relations) plantRelationSchema.parse(row);
    expect(byId.get('cherokee-purple')).toMatchObject({ daysToMaturity: 72, spacingCm: 76.2 });
    expect(byId.get('san-marzano')?.daysToMaturity).toBe(60);
    expect(byId.get('cherokee-purple')?.family).toBe('Solanaceae');
  }, 15000);
  it('keeps explicit seed ranges, alternatives and existing facts separate', () => {
    const plant = fixture('id,name,slug\n1,Bean,bean')[0]!;
    const url = 'https://example.org/bean';
    primarySeeds(
      {
        url,
        days_to_germination: '5–10 days',
        sowing_method: 'Direct sow 1/2 inch deep. Can also start indoors. Germinate at 68-86°F.',
        description: 'Heat-tolerant. Less cold tolerant than other beans.',
      },
      plant,
    );
    expect(plant).toMatchObject({
      daysToGermination: { min: 5, max: 10 },
      plantingDepthCm: { min: 1.27, max: 1.27 },
      germinationTemperatureC: { min: 20, max: 30 },
      seedingMethod: 'either',
      heatTolerant: true,
      frostTolerant: null,
    });
    expect(plant.coldTolerant).toBeUndefined();
    expect(plant.fieldSources.daysToGermination).toEqual([url]);
    plant.coldTolerant = false;
    primarySeeds({ url, days_to_germination: '2-3', description: 'Cold tolerant.' }, plant);
    expect(plant.daysToGermination).toEqual({ min: 5, max: 10 });
    expect(plant.coldTolerant).toBe(false);
    const other = fixture('id,name,slug\n2,Tree,tree')[0]!;
    primarySeeds(
      {
        url,
        days_to_germination: '14-21 days (grafted)',
        sowing_method: 'Transplant when soil reaches 70°F.',
      },
      other,
    );
    expect(other.daysToGermination).toBeUndefined();
    expect(other.germinationTemperatureC).toBeUndefined();
    expect(() => plantSchema.parse({ ...plant, daysToGermination: { min: 10, max: 2 } })).toThrow();
  });
  it('rejects stale, duplicate, malformed and misidentified supplements', () => {
    const plant = fixture('id,name,slug\n1,Bean,bean')[0]!;
    const fact = {
      slug: 'bean',
      varietyId: '1',
      botanicalName: plant.botanicalName,
      field: 'containerFriendly',
      value: false,
      quality: 'source',
      url: 'https://example.org/bean',
    };
    const apply = (row: object) =>
      fillGaps([plant], new Map([['1', plant]]), JSON.stringify([{ ...fact, ...row }]));
    for (const invalid of [
      { varietyId: '2' },
      { slug: 'corn' },
      { botanicalName: 'Other' },
      { value: 'false' },
      { value: null },
      { url: 'javascript:void(0)' },
      { quality: 'missing' },
      { field: 'license' },
    ]) {
      expect(() => apply(invalid)).toThrow();
    }
    apply({});
    expect(plant.containerFriendly).toBe(false);
    expect(() => apply({ value: true })).toThrow();
    apply({ field: 'transplantDaysAfterLastFrost', value: 0 });
    expect(() => apply({ field: 'transplantDaysAfterLastFrost', value: 7 })).toThrow();
    expect([null, undefined, ' ', 'unknown', 0, false].map(isGap)).toEqual([
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});
