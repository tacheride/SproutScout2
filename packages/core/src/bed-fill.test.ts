import { describe, expect, it } from 'vitest';
import { bedFill } from './bed-fill.js';
import { circleFitsInArea, fillRegion, type AreaShape } from './geometry.js';
import { inchesToCm } from './units.js';

const spacing = inchesToCm(12);
const bed: AreaShape = { type: 'rect', widthCm: inchesToCm(48), heightCm: inchesToCm(96) };

describe('bedFill', () => {
  it('fits 32 plants in a 4 by 8 foot bed at 12 inch spacing', () => {
    const result = bedFill(bed, [], spacing, 'grid');
    if (!result.ok) throw new Error(result.error);
    expect(result.value).toHaveLength(32);
    expect(result.value.at(-1)!.x).toBeCloseTo(3.5 * spacing, 10);
    expect(result.value.at(-1)!.y).toBeCloseTo(7.5 * spacing, 10);
    expect(result.value.every((point) => circleFitsInArea(bed, point, spacing / 2))).toBe(true);
  });

  it.each(['grid', 'staggered'] as const)(
    'keeps %s centers at the requested minimum spacing',
    (pattern) => {
      const result = bedFill(bed, [], spacing, pattern);
      if (!result.ok) throw new Error(result.error);
      expect(result.value.length).toBeGreaterThan(20);
      for (const [index, first] of result.value.entries()) {
        for (const second of result.value.slice(index + 1)) {
          expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeGreaterThanOrEqual(
            spacing - 1e-10,
          );
        }
      }
    },
  );

  it('accepts reversed rectangle corners and clips the visible grid to the bed', () => {
    const result = bedFill(
      { type: 'rect', widthCm: 40, heightCm: 40 },
      [
        { x: 30, y: 20 },
        { x: -10, y: 0 },
      ],
      10,
      'grid',
    );
    expect(result.ok && result.value).toEqual([
      { x: 5, y: 5 },
      { x: 15, y: 5 },
      { x: 25, y: 5 },
      { x: 5, y: 15 },
      { x: 15, y: 15 },
      { x: 25, y: 15 },
    ]);
  });

  it('fits tangential footprints in translated decimal polygons', () => {
    const result = bedFill(
      { type: 'rect', widthCm: 1, heightCm: 1 },
      [
        { x: 0.1, y: 0.1 },
        { x: 0.4, y: 0.1 },
        { x: 0.4, y: 0.4 },
        { x: 0.1, y: 0.4 },
      ],
      0.1,
      'grid',
    );
    expect(result.ok && result.value).toHaveLength(9);
  });

  it('rejects one corner and protects both fill entry points against excessive candidates', () => {
    expect(bedFill(bed, [{ x: 0, y: 0 }], spacing, 'grid').ok).toBe(false);
    expect(bedFill(bed, [], 0.001, 'grid').ok).toBe(false);
    expect(fillRegion({ region: bed, spacingCm: 0.001, pattern: 'grid' }).ok).toBe(false);
  });
});
