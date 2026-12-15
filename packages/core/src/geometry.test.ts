import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  circleFitsInArea,
  fillRegion,
  snapToGrid,
  type AreaShape,
  type Point,
} from './geometry.js';

const rect: AreaShape = { type: 'rect', widthCm: 100, heightCm: 60 };
const square: AreaShape = {
  type: 'polygon',
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ],
};

describe('circleFitsInArea', () => {
  it.each([
    [rect, { x: 50, y: 30 }, 10, true],
    [rect, { x: 5, y: 30 }, 10, false],
    [{ type: 'circle', diameterCm: 100 } as AreaShape, { x: 50, y: 50 }, 50, true],
    [{ type: 'circle', diameterCm: 100 } as AreaShape, { x: 90, y: 50 }, 10, true],
    [square, { x: 50, y: 50 }, 50, true],
    [square, { x: 5, y: 50 }, 10, false],
  ])('checks containment for %#', (area, center, radius, fits) => {
    expect(circleFitsInArea(area, center, radius)).toBe(fits);
  });

  it('rejects invalid shapes, points, and radii', () => {
    expect(circleFitsInArea({ type: 'rect', widthCm: 0, heightCm: 10 }, { x: 1, y: 1 }, 0)).toBe(
      false,
    );
    expect(circleFitsInArea(rect, { x: Number.NaN, y: 1 }, 0)).toBe(false);
    expect(circleFitsInArea(rect, { x: 1, y: 1 }, -1)).toBe(false);
    expect(
      circleFitsInArea(
        {
          type: 'polygon',
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
        { x: 0, y: 0 },
        0,
      ),
    ).toBe(false);
  });
});

describe('fillRegion', () => {
  it.each(['grid', 'staggered'] as const)('fills a rectangle using %s spacing', (pattern) => {
    const result = fillRegion({ region: rect, spacingCm: 10, pattern });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.length).toBeGreaterThan(0);
      expect(result.value.every((point) => circleFitsInArea(rect, point, 5))).toBe(true);
    }
  });

  it('handles circular and polygon regions', () => {
    const circle = fillRegion({
      region: { type: 'circle', diameterCm: 100 },
      spacingCm: 10,
      pattern: 'grid',
    });
    const polygon = fillRegion({
      region: square,
      spacingCm: 10,
      pattern: 'staggered',
      marginCm: 2,
    });
    expect(circle.ok && circle.value.length).toBeGreaterThan(0);
    expect(polygon.ok && polygon.value.every((point) => circleFitsInArea(square, point, 7))).toBe(
      true,
    );
  });

  it.each([
    [{ type: 'rect', widthCm: -1, heightCm: 5 } as AreaShape, 10, 'grid', 0],
    [rect, 0, 'grid', 0],
    [rect, 10, 'unknown', 0],
    [rect, 10, 'grid', -1],
  ])('returns an error for invalid inputs', (region, spacingCm, pattern, marginCm) => {
    expect(fillRegion({ region, spacingCm, pattern: pattern as 'grid', marginCm }).ok).toBe(false);
  });

  it('supports the densest staggered case in the tested range', () => {
    const region: AreaShape = { type: 'rect', widthCm: 300, heightCm: 300 };
    const result = fillRegion({ region, spacingCm: 1, pattern: 'staggered' });
    // 346 rows alternating 300 and 299 points.
    expect(result.ok && result.value).toHaveLength(173 * (300 + 299));
  });

  it('always returns points that fit their plant spacing footprint', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 300 }),
        fc.integer({ min: 2, max: 300 }),
        fc.integer({ min: 1, max: 30 }),
        fc.constantFrom('grid' as const, 'staggered' as const),
        (width, height, spacing, pattern) => {
          const area: AreaShape = { type: 'rect', widthCm: width, heightCm: height };
          const result = fillRegion({ region: area, spacingCm: spacing, pattern });
          return (
            result.ok && result.value.every((point) => circleFitsInArea(area, point, spacing / 2))
          );
        },
      ),
      { numRuns: 1000 },
    );
  });

  it('accepts empty regions that are too small for the spacing', () => {
    const result = fillRegion({
      region: { type: 'rect', widthCm: 2, heightCm: 2 },
      spacingCm: 10,
      pattern: 'grid',
    });
    expect(result).toEqual({ ok: true, value: [] });
  });
});

describe('snapToGrid', () => {
  it('rounds each coordinate to the nearest step', () => {
    expect(snapToGrid({ x: 13, y: 24 }, 10)).toEqual({ ok: true, value: { x: 10, y: 20 } });
  });

  it.each([
    [{ x: Number.NaN, y: 0 }, 10],
    [{ x: 0, y: 0 }, 0],
  ] as [Point, number][])('rejects invalid input', (point, step) => {
    expect(snapToGrid(point, step).ok).toBe(false);
  });
});
