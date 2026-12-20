import { it, expect } from 'vitest';
import { proposeSuccession, type SuccessionInput } from './succession.js';
import { indexRelations } from './placement.js';
import { monthDaySchema } from '@sproutscout/shared';
const plant = {
  slug: 'leaf',
  commonName: 'Lettuce',
  family: 'Asteraceae',
  category: 'greens',
  botanicalName: null,
  spacingCm: 15,
  daysToMaturity: 30,
  frostTolerant: null,
};
const base: SuccessionInput = {
  plant,
  area: { type: 'rect', widthCm: 30, heightCm: 15 },
  others: [],
  relations: new Map(),
  firstStart: '2026-04-01',
  intervalDays: 15,
  rounds: 4,
  pattern: 'grid',
  lastSpringFrost: monthDaySchema.parse('04-01'),
  firstFallFrost: monthDaySchema.parse('05-15'),
};
it('scans deterministically, reserves space through harvest, then reuses it', () => {
  const result = proposeSuccession(base);
  expect(result).toEqual(proposeSuccession(base));
  expect(result.map((r) => r.point?.x)).toEqual([7.5, 22.5, undefined, 7.5]);
  expect(result[2]?.reason).toContain('Spacing');
  expect(result[0]).toMatchObject({
    harvest: '2026-05-01',
    end: '2026-05-15',
    flags: ['Assumed 14-day harvest', 'Frost unverified'],
  });
  expect(base.others).toHaveLength(0);
});
it('honors both frost boundaries inclusively, including seasons over New Year', () => {
  const sensitive = {
    ...base,
    plant: { ...plant, frostTolerant: false },
    firstStart: '2026-03-17',
    rounds: 3,
  };
  expect(proposeSuccession(sensitive).map((r) => r.reason)).toEqual([
    'Before last spring frost',
    null,
    'Past first fall frost',
  ]);
  expect(
    proposeSuccession({
      ...sensitive,
      firstStart: '2026-12-20',
      lastSpringFrost: monthDaySchema.parse('10-01'),
      firstFallFrost: monthDaySchema.parse('03-01'),
    }).map((r) => r.reason),
  ).toEqual([null, null, 'Past first fall frost']);
  expect(proposeSuccession({ ...sensitive, lastSpringFrost: null })[0]?.flags).toContain(
    'Frost unverified',
  );
});
it('ranks companions first, rejects antagonists and respects known harvest windows', () => {
  const neighbor = {
    id: 'a',
    point: { x: 90, y: 7.5 },
    plant: { ...plant, slug: 'basil' },
    interval: null,
  };
  const input = {
    ...base,
    plant: { ...plant, frostTolerant: true, harvestWindowDays: 7 },
    rounds: 1,
    others: [neighbor],
  };
  const relation = {
    plantId: 'leaf',
    otherPlantId: 'basil',
    otherTerm: null,
    source: 'test',
    reason: null,
  };
  const first = proposeSuccession({
    ...input,
    area: { type: 'rect', widthCm: 110, heightCm: 15 },
    relations: indexRelations([{ ...relation, relation: 'companion' }]),
  })[0];
  expect(first).toMatchObject({
    point: { x: 30, y: 7.5 },
    end: '2026-05-08',
    flags: ['Incomplete neighbor data'],
  });
  expect(
    proposeSuccession({
      ...input,
      others: [{ ...neighbor, point: { x: 45, y: 7.5 } }],
      relations: indexRelations([{ ...relation, relation: 'antagonist' }]),
    })[0]?.reason,
  ).toContain('Antagonist');
});
it('handles staggered rows, missing data and invalid options', () => {
  expect(
    proposeSuccession({
      ...base,
      area: { type: 'rect', widthCm: 20, heightCm: 30 },
      pattern: 'staggered',
      rounds: 2,
    })[1]?.point,
  ).toEqual({ x: 7.5, y: 22.5 });
  expect(
    proposeSuccession({ ...base, area: { type: 'circle', diameterCm: 10 } })[0]?.reason,
  ).toContain('No space');
  for (const patch of [
    { rounds: 13 },
    { rounds: 0 },
    { intervalDays: 0 },
    { plant: { ...plant, spacingCm: null } },
    { area: { type: 'circle' as const, diameterCm: 99999 } },
  ])
    expect(() => proposeSuccession({ ...base, ...patch })).toThrow();
});
