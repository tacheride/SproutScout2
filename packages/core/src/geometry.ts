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
    case 'rect':
      return (
        center.x >= radiusCm &&
        center.y >= radiusCm &&
        center.x <= area.widthCm - radiusCm &&
        center.y <= area.heightCm - radiusCm
      );
    case 'circle':
      return (
        distance(center, { x: area.diameterCm / 2, y: area.diameterCm / 2 }) <=
        area.diameterCm / 2 - radiusCm
      );
    case 'polygon': {
      if (!polygonContains(area.points, center)) return false;
      for (let i = 0; i < area.points.length; i++) {
        const a = area.points[i];
        const b = area.points[(i + 1) % area.points.length];
        if (a && b && distanceToSegment(center, a, b) < radiusCm) return false;
      }
      return true;
    }
  }
}

function bounds(area: AreaShape): { minX: number; minY: number; maxX: number; maxY: number } {
  if (area.type === 'rect') return { minX: 0, minY: 0, maxX: area.widthCm, maxY: area.heightCm };
  if (area.type === 'circle')
    return { minX: 0, minY: 0, maxX: area.diameterCm, maxY: area.diameterCm };
  return {
    minX: Math.min(...area.points.map((point) => point.x)),
    minY: Math.min(...area.points.map((point) => point.y)),
    maxX: Math.max(...area.points.map((point) => point.x)),
    maxY: Math.max(...area.points.map((point) => point.y)),
  };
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
  const rowStep = pattern === 'staggered' ? spacingCm * 0.866 : spacingCm;
  const points: Point[] = [];
  let row = 0;
  for (let y = box.minY + radius; y <= box.maxY - radius; y += rowStep, row++) {
    const offset = pattern === 'staggered' && row % 2 === 1 ? spacingCm / 2 : 0;
    for (let x = box.minX + radius + offset; x <= box.maxX - radius; x += spacingCm) {
      const point = { x, y };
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
