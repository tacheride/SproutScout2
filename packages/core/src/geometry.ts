import type { Result } from './units.js';

export interface Point {
  x: number;
  y: number;
}
export type Polygon = readonly Point[];
export type AreaShape =
  | { type: 'rect'; widthCm: number; heightCm: number }
  | { type: 'circle'; diameterCm: number }
  | { type: 'polygon'; points: Polygon };
export type RegionPattern = 'grid' | 'staggered';
export interface FillRegionOptions {
  region: AreaShape;
  spacingCm: number;
  pattern: RegionPattern;
  marginCm?: number;
}

const finitePoint = (point: Point): boolean => Number.isFinite(point.x) && Number.isFinite(point.y);
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const roundingAllowance = (scale: number): number => 8 * Number.EPSILON * scale;

function polygonContains(points: Polygon, point: Point): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if (!a || !b) continue;
    const crosses =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, a);
  const projection = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared),
  );
  return distance(point, { x: a.x + projection * dx, y: a.y + projection * dy });
}

function validArea(area: AreaShape): boolean {
  switch (area.type) {
    case 'rect':
      return (
        Number.isFinite(area.widthCm) &&
        area.widthCm > 0 &&
        Number.isFinite(area.heightCm) &&
        area.heightCm > 0
      );
    case 'circle':
      return Number.isFinite(area.diameterCm) && area.diameterCm > 0;
    case 'polygon':
      return area.points.length >= 3 && area.points.every(finitePoint);
  }
}

export function circleFitsInArea(area: AreaShape, center: Point, radiusCm: number): boolean {
  if (!validArea(area) || !finitePoint(center) || !Number.isFinite(radiusCm) || radiusCm < 0)
    return false;
  switch (area.type) {
    case 'rect': {
      const xTolerance = roundingAllowance(Math.max(area.widthCm, Math.abs(center.x), radiusCm));
      const yTolerance = roundingAllowance(Math.max(area.heightCm, Math.abs(center.y), radiusCm));
      return (
        center.x >= radiusCm - xTolerance &&
        center.y >= radiusCm - yTolerance &&
        center.x <= area.widthCm - radiusCm + xTolerance &&
        center.y <= area.heightCm - radiusCm + yTolerance
      );
    }
    case 'circle': {
      const radius = area.diameterCm / 2;
      return (
        distance(center, { x: radius, y: radius }) <= radius - radiusCm + roundingAllowance(radius)
      );
    }
    case 'polygon': {
      if (!polygonContains(area.points, center)) return false;
      for (let i = 0; i < area.points.length; i++) {
        const a = area.points[i];
        const b = area.points[(i + 1) % area.points.length];
        if (a && b) {
          const scale = Math.max(
            Math.abs(a.x),
            Math.abs(a.y),
            Math.abs(b.x),
            Math.abs(b.y),
            radiusCm,
          );
          if (distanceToSegment(center, a, b) < radiusCm - roundingAllowance(scale)) return false;
        }
      }
      return true;
    }
  }
}

export function bounds(area: AreaShape): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (area.type === 'rect') return { minX: 0, minY: 0, maxX: area.widthCm, maxY: area.heightCm };
  if (area.type === 'circle')
    return { minX: 0, minY: 0, maxX: area.diameterCm, maxY: area.diameterCm };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of area.points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

function positionCount(steps: number): number {
  if (steps < -1) return 0;
  return Math.floor(steps + roundingAllowance(Math.max(1, Math.abs(steps)))) + 1;
}

export function fillRegion(options: FillRegionOptions): Result<Point[]> {
  const { region, spacingCm, pattern, marginCm = 0 } = options;
  if (!validArea(region))
    return {
      ok: false,
      error: 'Region must have valid dimensions or at least three finite polygon points.',
    };
  if (!Number.isFinite(spacingCm) || spacingCm <= 0)
    return { ok: false, error: 'Spacing must be a positive finite number.' };
  if (!Number.isFinite(marginCm) || marginCm < 0)
    return { ok: false, error: 'Margin must be a nonnegative finite number.' };
  if (pattern !== 'grid' && pattern !== 'staggered')
    return { ok: false, error: 'Pattern must be grid or staggered.' };
  const box = bounds(region);
  const radius = spacingCm / 2 + marginCm;
  if (!Number.isFinite(radius) || radius === 0)
    return { ok: false, error: 'The spacing footprint is outside the supported range.' };
  const staggered = pattern === 'staggered';
  const rowStep = staggered ? spacingCm * (Math.sqrt(3) / 2) : spacingCm;
  const columnSteps = (box.maxX - box.minX - radius - radius) / spacingCm;
  const columns = positionCount(columnSteps);
  const rows = positionCount((box.maxY - box.minY - radius - radius) / rowStep);
  if (columns === 0 || rows === 0) return { ok: true, value: [] };

  const candidates = rows * columns;
  const edges = region.type === 'polygon' ? region.points.length : 1;
  if (!Number.isFinite(candidates) || candidates > 110_000 || candidates * edges > 2_000_000)
    return { ok: false, error: 'This region is too large for that spacing.' };

  const staggeredColumns = staggered ? positionCount(columnSteps - 0.5) : columns;
  const points: Point[] = [];
  for (let row = 0; row < rows; row++) {
    const offset = staggered && row % 2 === 1 ? 0.5 : 0;
    const rowColumns = offset ? staggeredColumns : columns;
    const y = box.minY + (radius + row * rowStep);
    for (let column = 0; column < rowColumns; column++) {
      const point = { x: box.minX + (radius + (column + offset) * spacingCm), y };
      if (circleFitsInArea(region, point, radius)) points.push(point);
    }
  }
  return { ok: true, value: points };
}

export function snapToGrid(point: Point, stepCm: number): Result<Point> {
  if (!finitePoint(point)) return { ok: false, error: 'Point coordinates must be finite.' };
  if (!Number.isFinite(stepCm) || stepCm <= 0)
    return { ok: false, error: 'Grid step must be a positive finite number.' };
  return {
    ok: true,
    value: { x: Math.round(point.x / stepCm) * stepCm, y: Math.round(point.y / stepCm) * stepCm },
  };
}
