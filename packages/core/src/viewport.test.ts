import { expect, it } from 'vitest';
import { bounded, initialView, projection, zoomAt } from './viewport.js';
it('anchors pinch zoom and clamps all four edges', () => {
  const v = zoomAt(initialView, 2, { x: 60, y: 80 }, 120, 200);
  expect(v).toEqual({ x: 30, y: 40, zoom: 2 });
  expect(bounded({ x: -4, y: 700, zoom: 10 }, 120, 200)).toEqual({ x: 0, y: 175, zoom: 8 });
  expect(zoomAt(v, 0.5, { x: 60, y: 80 }, 120, 200)).toEqual(initialView);
});
it.each([1, 2, 8])('round trips cm through landscape and portrait letterboxing at %i×', (zoom) => {
  for (const [w, h] of [
    [340, 600],
    [870, 320],
  ] as const) {
    const p = projection({ x: 4, y: 15, zoom }, 120, 240, w, h);
    const result = p.toCm(p.toScreen({ x: 88.4, y: 62.3 }));
    expect(result.x).toBeCloseTo(88.4);
    expect(result.y).toBeCloseTo(62.3);
  }
});
