import { bedFill, occupancy, overlaps, type Interval, type Point } from '@sproutscout/core';
import type { Area, Planting } from '@sproutscout/shared';
import { dimensions } from './landscape.js';
import { shapeOf } from './scene.js';

export function blockLayout(area: Area) {
  const { w, h } = dimensions(area);
  const lengthCm = Math.max(w, h),
    depthCm = Math.min(w, h);
  const layouts: number[][] = [[lengthCm]];
  if (area.shape === 'rect' && area.kind === 'bed') {
    for (let count = 2; count <= 4 && lengthCm >= 60 * count - 0.001; count++) {
      const unit = lengthCm / 30.48;
      const even = lengthCm / count;
      // Distribute whole feet first on standard beds, e.g. 8 ft becomes 3 + 3 + 2.
      const feet = Math.round(unit);
      layouts.push(
        Array.from({ length: count }, (_, i) =>
          Math.abs(unit - feet) < 0.001 && feet >= count * 2
            ? (lengthCm * (Math.floor(feet / count) + Number(i < feet % count))) / feet
            : even,
        ),
      );
    }
  }
  const weights = area.blocks?.widths ?? layouts[Math.min(2, layouts.length - 1)]!;
  const total = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((v) => lengthCm * (v / total));
  return { widths, layouts, lengthCm, depthCm, horizontal: w >= h };
}
export function hasPlans(area: Area) {
  return Object.values(area.blocks?.seasons ?? {}).some((slots) => slots.some(Boolean));
}
export function memberships(area: Area) {
  const members = new Map<string, { year: number; index: number }>();
  for (const [year, slots] of Object.entries(area.blocks?.seasons ?? {}))
    slots.forEach((assignment, index) =>
      assignment?.plantingIds.forEach((id) => members.set(id, { year: Number(year), index })),
    );
  return members;
}
export function extent(area: Area, index: number) {
  const { horizontal, widths, depthCm } = blockLayout(area);
  const start = widths.slice(0, index).reduce((a, b) => a + b, 0);
  const end = start + widths[index]!;
  return { start, end, horizontal, depthCm };
}
export function fitBlock(area: Area, index: number, spacing: number, rowSpacing?: unknown) {
  const { horizontal, start, end, depthCm } = extent(area, index);
  const rect = horizontal
    ? [
        { x: start, y: 0 },
        { x: end, y: depthCm },
      ]
    : [
        { x: 0, y: start },
        { x: depthCm, y: end },
      ];
  const grid = bedFill(shapeOf(area), area.shape === 'rect' ? rect : [], spacing, 'grid');
  if (!grid.ok || typeof rowSpacing !== 'number' || rowSpacing <= spacing) return grid;
  // Thin the grid across rows without reducing the catalog distance between plants.
  const stride = Math.ceil(rowSpacing / spacing - 1e-8);
  const groups = new Map<number, Point[]>();
  for (const p of grid.value) {
    const key = Math.round(((horizontal ? p.x : p.y) - start - spacing / 2) / spacing) % stride;
    const points = groups.get(key) ?? [];
    points.push(p);
    groups.set(key, points);
  }
  // Curved edges can clip the outside rows entirely.
  return {
    ok: true as const,
    value: [...groups.values()].reduce(
      (largest, next) => (largest.length >= next.length ? largest : next),
      [] as Point[],
    ),
  };
}
// A block is one planting with a quantity. Limit the number of decorative
// symbols drawn even for dense sowings. The block editor lists the real count.
export function blockArt(area: Area, index: number, quantity: number) {
  if (area.shape !== 'rect') return [];
  const { start, end, depthCm, horizontal } = extent(area, index);
  const count = Math.min(20, quantity);
  const columns = Math.max(
    1,
    Math.min(count, Math.round(Math.sqrt((count * (end - start)) / depthCm))),
  );
  const rows = Math.ceil(count / columns);
  const width = (end - start) / columns,
    height = depthCm / rows;
  return Array.from({ length: count }, (_, i) => {
    const a = start + width * ((i % columns) + 0.5),
      b = height * (Math.floor(i / columns) + 0.5);
    return { x: horizontal ? a : b, y: horizontal ? b : a, size: Math.min(width, height) * 0.85 };
  });
}
export function intersects(area: Area, index: number, point: Point, radius: number) {
  if (area.shape !== 'rect') return true;
  const { horizontal, start, end } = extent(area, index);
  const position = horizontal ? point.x : point.y;
  return position + radius > start + 0.0001 && position - radius < end - 0.0001;
}
export function reservations(area: Area, rows: Planting[]) {
  const byId = new Map<string, Planting>(rows.map((r) => [r.id, r]));
  return Object.values(area.blocks?.seasons ?? {}).flatMap((slots) =>
    slots.flatMap((assignment, index) => {
      if (!assignment) return [];
      const dates = assignment.plantingIds
        .map((id) => byId.get(id))
        .map((row) => row && occupancy(row));
      const first = dates[0],
        last = dates[2];
      const interval = first && last ? { start: first.start, end: last.end } : null;
      return [{ index, interval }];
    }),
  );
}
export function reserved(
  area: Area,
  plans: ReturnType<typeof reservations>,
  point: Point,
  radius: number,
  dates: Interval | null,
) {
  return plans.find((p) => overlaps(p.interval, dates) && intersects(area, p.index, point, radius));
}
