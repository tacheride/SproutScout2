import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  cToF,
  cmToInches,
  fToC,
  formatLength,
  formatWeight,
  gToLbOz,
  inchesToCm,
  parseLength,
} from './units.js';

describe('unit conversions', () => {
  it.each([
    [0, 32],
    [100, 212],
    [-40, -40],
  ])('converts %i C to %i F', (c, f) => {
    expect(cToF(c)).toBe(f);
    expect(fToC(f)).toBe(c);
  });

  it.each([
    [0, 0],
    [2.54, 1],
    [30.48, 12],
  ])('converts %i cm to %i inches', (cm, inches) => {
    expect(cmToInches(cm)).toBe(inches);
    expect(inchesToCm(inches)).toBe(cm);
  });

  it.each([
    ["4'2", 127],
    ['50 in', 127],
    ['4.5 ft', 137.16],
    [' 12 in ', 30.48],
    ['2 ft 3 in', 68.58],
  ])('parses %s', (input, expected) => {
    const result = parseLength(input);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBeCloseTo(expected, 8);
  });

  it.each(['', 'banana', '4 feet 2 inches', "4'12", '-3 in'])(
    'rejects malformed length %s',
    (input) => {
      expect(parseLength(input).ok).toBe(false);
    },
  );

  it('formats lengths in feet and inches', () => {
    expect(formatLength(127)).toBe('4 ft 2 in');
    expect(formatLength(0)).toBe('0 ft 0 in');
  });

  it.each([
    [0, { pounds: 0, ounces: 0 }],
    [28.349523125, { pounds: 0, ounces: 1 }],
    [453.59237, { pounds: 1, ounces: 0 }],
  ])('converts %i grams to pounds and ounces', (grams, expected) =>
    expect(gToLbOz(grams)).toEqual(expected),
  );

  it('formats weight', () => {
    expect(formatWeight(453.59237)).toBe('1 lb 0 oz');
    expect(formatWeight(28.349523125)).toBe('0 lb 1 oz');
  });

  it('round trips formatted lengths within half a centimeter', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100_000, noNaN: true }), (cm) => {
        const parsed = parseLength(formatLength(cm));
        return parsed.ok && Math.abs(parsed.value - cm) <= 0.5;
      }),
      { numRuns: 2000 },
    );
  });
});
