import { it, expect } from 'vitest';
import { checkPlacement, indexRelations, relationBetween, type Facts } from './placement.js';
const plant: Facts = {
  slug: 'red-tomato',
  commonName: 'Red Tomato',
  family: 'Solanaceae',
  botanicalName: null,
  category: 'warm_season',
  spacingCm: 30,
  daysToMaturity: 55,
};
const second = { ...plant, slug: 'dwarf-basil', commonName: 'Dwarf Basil', family: 'Lamiaceae' };
const interval = { start: '2026-03-01', end: '2026-07-01' };
const base = {
  area: { type: 'rect' as const, widthCm: 200, heightCm: 200 },
  plant,
  positionCm: { x: 30, y: 30 },
  interval,
};
const neighbor = { id: '2', plant: second, point: { x: 59, y: 30 }, interval };
const source = {
  plantId: plant.slug,
  source: 'source',
  reason: null,
  otherPlantId: null,
  otherTerm: 'basil',
  relation: 'companion' as const,
};
it('matches normalized whole phrases in either direction with antagonist priority', () => {
  expect(relationBetween(second, plant, indexRelations([source]))?.relation).toBe('companion');
  expect(
    relationBetween(plant, second, indexRelations([{ ...source, otherTerm: 'bas' }])),
  ).toBeUndefined();
  const relations = indexRelations([
    source,
    { ...source, plantId: second.slug, otherTerm: 'Red--Tomato', relation: 'antagonist' },
  ]);
  const result = checkPlacement({
    ...base,
    others: [{ ...neighbor, point: { x: 96, y: 30 } }],
    relations,
  });
  expect(result.antagonists).toHaveLength(1);
  expect(result.companions).toHaveLength(0);
  expect(
    checkPlacement({ ...base, others: [{ ...neighbor, point: { x: 96.1, y: 30 } }], relations })
      .valid,
  ).toBe(true);
});
it('honors 1 cm tolerance, missing information, boundaries and previous families', () => {
  expect(checkPlacement({ ...base, others: [neighbor] }).valid).toBe(true);
  const close = { ...neighbor, point: { x: 58, y: 30 }, interval: null };
  expect(checkPlacement({ ...base, others: [close] })).toMatchObject({
    valid: false,
    spacingOverlaps: ['2'],
    missingData: ['neighborDates'],
  });
  expect(checkPlacement({ ...base, positionCm: { x: 14, y: 15 }, others: [] }).outOfBounds).toBe(
    true,
  );
  expect(checkPlacement({ ...base, plant: { ...plant, spacingCm: null }, others: [] }).valid).toBe(
    false,
  );
  expect(
    checkPlacement({
      ...base,
      others: [{ ...close, plant, interval: { start: '2023-05-01', end: '2023-09-01' } }],
    }),
  ).toMatchObject({ valid: true, rotationWarnings: ['2'] });
});

it('skips unknown families and plantings outside the previous three years', () => {
  for (const family of [null, 'unknown', plant.family]) {
    const crop = { ...plant, family };
    const history = {
      ...neighbor,
      plant: crop,
      interval: { start: '2022-04-01', end: family === plant.family ? '2022-10-10' : '2025-08-01' },
    };
    expect(checkPlacement({ ...base, plant: crop, others: [history] }).rotationWarnings).toEqual(
      [],
    );
  }
});
