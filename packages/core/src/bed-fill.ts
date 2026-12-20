import {
  circleFitsInArea,
  fillRegion,
  type AreaShape,
  type Point,
  type RegionPattern,
} from './geometry.js';
import type { Result } from './units.js';

const maxCandidates = 10_000;
const maxVertices = 1_024;
const maxEdgeChecks = 1_000_000;

function bounds(shape: AreaShape) {
  if (shape.type === 'rect') return { width: shape.widthCm, height: shape.heightCm };
  if (shape.type === 'circle') return { width: shape.diameterCm, height: shape.diameterCm };
  if (shape.points.length < 3 || shape.points.length > maxVertices) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of shape.points) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { width: maxX - minX, height: maxY - minY };
}

function validBounds(
  dimensions: ReturnType<typeof bounds>,
): dimensions is NonNullable<ReturnType<typeof bounds>> {
  return (
    dimensions !== null &&
    [dimensions.width, dimensions.height].every((size) => Number.isFinite(size) && size > 0)
  );
}

export function bedFill(
  area: AreaShape,
  region: Point[],
  spacingCm: number,
  pattern: RegionPattern,
): Result<Point[]> {
  if (!Number.isFinite(spacingCm) || spacingCm <= 0) {
    return { ok: false, error: 'Spacing must be a positive finite number.' };
  }
  if (pattern !== 'grid' && pattern !== 'staggered') {
    return { ok: false, error: 'Pattern must be grid or staggered.' };
  }
  if (!validBounds(bounds(area))) return { ok: false, error: 'Bed must have valid dimensions.' };
  if (region.length === 1)
    return { ok: false, error: 'Draw at least two corners to fill a region.' };

  let fillShape: AreaShape = area;
  let offset = { x: 0, y: 0 };
  if (region.length === 2) {
    const [first, second] = region as [Point, Point];
    offset = { x: Math.min(first.x, second.x), y: Math.min(first.y, second.y) };
    fillShape = {
      type: 'rect',
      widthCm: Math.abs(first.x - second.x),
      heightCm: Math.abs(first.y - second.y),
    };
  } else if (region.length > 2) {
    fillShape = { type: 'polygon', points: region };
  }
  const dimensions = bounds(fillShape);
  if (!validBounds(dimensions))
    return { ok: false, error: 'Fill region must have valid dimensions.' };

  const columns = Math.ceil(dimensions.width / spacingCm);
  const rowSpacing = pattern === 'staggered' ? spacingCm * (Math.sqrt(3) / 2) : spacingCm;
  const rows = Math.ceil(dimensions.height / rowSpacing);
  const candidates = columns * rows;
  const fillEdges = fillShape.type === 'polygon' ? fillShape.points.length : 1;
  const bedEdges = region.length > 0 && area.type === 'polygon' ? area.points.length : 0;
  if (candidates > maxCandidates || candidates * (fillEdges + bedEdges) > maxEdgeChecks) {
    return {
      ok: false,
      error:
        'This region is too large for that spacing. Draw a smaller region or increase the spacing.',
    };
  }

  const result = fillRegion({ region: fillShape, spacingCm, pattern });
  if (!result.ok || region.length === 0) return result;

  const points = result.value
    .map((point) => ({ x: point.x + offset.x, y: point.y + offset.y }))
    .filter((point) => circleFitsInArea(area, point, spacingCm / 2));
  return { ok: true, value: points };
}
