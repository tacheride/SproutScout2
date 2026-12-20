import { expect, it } from 'vitest';
import { isoDateSchema, ulidSchema } from '@sproutscout/shared';
import { evaluateFrost, forecastLows } from './frost.js';

it('uses the garden night across midnight and daylight saving, with a 48-hour cutoff', () => {
  const now = Date.parse('2026-03-08T00:00:00Z');
  const samples = [
    [-1, -10],
    [0, 2],
    [7, 1],
    [9, -2],
    [22, null],
    [24, 3],
    [48, -20],
  ] as const;
  const hours = samples.map(([h, temperatureC]) => ({
    time: new Date(now + h * 3600000).toISOString(),
    temperatureC,
  }));
  expect(forecastLows(hours, 'America/Chicago', now)).toEqual([
    { night: '2026-03-07', lowC: -2 },
    { night: '2026-03-08', lowC: 3 },
  ]);
});

it('includes sensitive crops at the threshold and identifies assumed warm-season risks only', () => {
  const id = ulidSchema.parse('0'.repeat(26));
  const crop = {
    id,
    areaId: id,
    deletedAt: null,
    name: 'Tomato',
    category: 'warm_season',
    perennial: false,
    frostTolerant: false,
    method: 'transplant' as const,
    status: 'planned' as const,
    transplantDate: isoDateSchema.parse('2026-05-01'),
    removeDate: null,
    harvestEnd: null,
    sowDate: null,
  };
  const result = evaluateFrost({
    thresholdC: 1,
    forecast: [
      { night: '2026-05-01', lowC: 1 },
      { night: '2026-05-02', lowC: 1.1 },
    ],
    plantings: [
      crop,
      { ...crop, frostTolerant: null },
      { ...crop, frostTolerant: true },
      { ...crop, frostTolerant: null, category: 'cool_season' },
      { ...crop, status: 'done' },
      { ...crop, transplantDate: isoDateSchema.parse('2026-05-02') },
      { ...crop, transplantDate: null },
      { ...crop, removeDate: isoDateSchema.parse('2026-04-30') },
    ],
  });
  expect(result).toHaveLength(1);
  expect(result[0]?.risks.map((r) => r.assumed)).toEqual([false, true]);
});
