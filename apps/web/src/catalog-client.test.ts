import { createPlantSearchIndex } from './plantSearch.js';
import { describe, expect, it } from 'vitest';
import { fitsUsdaZone, type CatalogPlant } from './catalog-client.js';

const plants: CatalogPlant[] = [
  {
    slug: 'tomato',
    kind: 'species',
    parentId: null,
    commonName: 'Tomato',
    botanicalName: 'Solanum lycopersicum',
    family: 'Solanaceae',
    category: 'warm_season',
    lifeCycle: 'annual',
    spacingCm: 45,
    daysToMaturity: 75,
    sun: 'full',
    usdaZoneMin: null,
    usdaZoneMax: null,
  },
  {
    slug: 'basil',
    kind: 'species',
    parentId: null,
    commonName: 'Basil',
    botanicalName: 'Ocimum basilicum',
    family: 'Lamiaceae',
    category: 'herb',
    lifeCycle: 'annual',
    spacingCm: 25,
    daysToMaturity: 60,
    sun: 'full',
    usdaZoneMin: null,
    usdaZoneMax: null,
  },
];

describe('offline catalog search index', () => {
  it('matches prefixes and scientific names, ranking common-name matches first', () => {
    const search = createPlantSearchIndex(plants);
    expect(search('toma').map((plant) => plant.slug)).toEqual(['tomato']);
    expect(search('tomto').map((plant) => plant.slug)).toEqual(['tomato']);
    expect(search('solanum').map((plant) => plant.slug)).toEqual(['tomato']);
    expect(search('').map((plant) => plant.slug)).toEqual(['tomato', 'basil']);
  });

  it('matches a planting calendar or a perennial zone range', () => {
    expect(fitsUsdaZone({ ...plants[0]!, zoneCalendars: { '5': {} } }, 5)).toBe(true);
    expect(fitsUsdaZone({ ...plants[0]!, usdaZoneMin: '4', usdaZoneMax: '8' }, 5)).toBe(false);
    expect(
      fitsUsdaZone(
        { ...plants[0]!, lifeCycle: 'perennial', usdaZoneMin: '4', usdaZoneMax: '8' },
        5,
      ),
    ).toBe(true);
  });
});
