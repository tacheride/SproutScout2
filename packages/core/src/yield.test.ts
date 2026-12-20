import { expect, it } from 'vitest';
import { isoDateSchema, ulidSchema } from '@sproutscout/shared';
import { aggregateYield } from './yield.js';

it('sums measured harvests across plantings without losing zero or unlinked harvests', () => {
  const id = (i: number) => ulidSchema.parse(String(i).padStart(26, '0'));
  const plantings = [
    { id: id(1), plantId: 'pea' },
    { id: id(2), plantId: 'pea' },
  ];
  const first = {
    date: isoDateSchema.parse('2025-12-31'),
    areaId: id(3),
    plantingId: id(1),
    harvestWeightG: 1021,
    deletedAt: null,
  };
  const entries = [
    first,
    {
      ...first,
      plantingId: id(2),
      areaId: id(4),
      harvestWeightG: 200,
      date: isoDateSchema.parse('2026-01-01'),
    },
    { ...first, harvestWeightG: null, areaId: id(7) },
    { ...first, deletedAt: '2026-01-01T00:00:00.000Z' },
    { ...first, plantingId: null, areaId: null, harvestWeightG: 0 },
    { ...first, plantingId: id(8), harvestWeightG: 4 },
  ];
  expect([...aggregateYield(entries, plantings, 'plant')]).toEqual([
    ['pea', 1221],
    [null, 4],
  ]);
  expect([...aggregateYield(entries, plantings, 'area')]).toEqual([
    [id(3), 1025],
    [id(4), 200],
    [null, 0],
  ]);
  expect([...aggregateYield(entries, plantings, 'year')]).toEqual([
    ['2025', 1025],
    ['2026', 200],
  ]);
});
