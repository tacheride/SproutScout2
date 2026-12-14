// @vitest-environment node
import { readFileSync } from 'node:fs';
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
    const { plants, relations, issues } = normalizeCatalog({
      varietiesCsv,
      categoriesCsv,
      plantingCalendarCsv: source('planting_calendar.csv'),
      sourcesCsv: source('sources.csv'),
      careOverridesCsv: source('care-overrides.csv'),
      companionPlantsCsv: source('companion_plants.csv'),
      genusFamilyMapCsv: readFileSync('packages/catalog/data/genus-family-map.csv', 'utf8'),
      coreCropsYaml: readFileSync('data/core-crops.yml', 'utf8'),
    });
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
});
