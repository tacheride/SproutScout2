import { expect, it } from 'vitest';
import { isoDateSchema } from '@sproutscout/shared';
import { occupancy, overlaps, seasonState } from './occupancy.js';
const row = {
  sowDate: isoDateSchema.parse('2026-04-02'),
  transplantDate: isoDateSchema.parse('2026-05-04'),
  removeDate: null,
  harvestEnd: isoDateSchema.parse('2026-09-16'),
};
it('uses inclusive dates and keeps unknown intervals conservative', () => {
  const interval = occupancy(row);
  expect(interval).toEqual({ start: '2026-05-04', end: '2026-09-16' });
  expect(overlaps(interval, { start: '2026-09-16', end: '2026-10-01' })).toBe(true);
  expect(overlaps(interval, { start: '2026-09-17', end: '2026-10-01' })).toBe(false);
  expect(overlaps(interval, occupancy({ ...row, harvestEnd: null }))).toBe(true);
  expect(seasonState(row, false, '2026-09-17').ghost).toBe(true);
  expect(seasonState(row, true, '2026-09-17')).toEqual({ ghost: false, dormant: true });
  expect(occupancy({ ...row, removeDate: isoDateSchema.parse('2026-08-12') })?.end).toBe(
    '2026-08-12',
  );
});
