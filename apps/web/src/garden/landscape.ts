import type { Area, AreaKind } from '@sproutscout/shared';
import type { AreaDraft } from '@sproutscout/local-db';

export const presets = {
  tree: { name: 'Tree', shape: 'circle', width: 152.4, height: 152.4 },
  path: { name: 'Path', shape: 'rect', width: 60.96, height: 243.84 },
  structure: { name: 'Structure', shape: 'rect', width: 182.88, height: 121.92 },
  pot: { name: 'Pot', shape: 'circle', width: 45.72, height: 45.72 },
} as const;
export type Preset = Exclude<AreaKind, 'bed'>;

export function nextName(kind: Preset, areas: Area[]) {
  const name = presets[kind].name;
  let index = 1;
  while (areas.some((a) => a.name === name + ' ' + index)) index++;
  return name + ' ' + index;
}

export function landscape(kind: Preset, areas: Area[]): AreaDraft {
  const { shape, width, height } = presets[kind];
  return {
    kind,
    shape,
    name: nextName(kind, areas),
    sun: 'unknown',
    notes: null,
    xCm: 0,
    yCm: 0,
    rotationDeg: 0,
    widthCm: shape === 'rect' ? width : null,
    heightCm: shape === 'rect' ? height : null,
    diameterCm: shape === 'circle' ? width : null,
    pointsCm: null,
  };
}

export function dimensions(a: AreaDraft) {
  return {
    w: a.widthCm ?? a.diameterCm ?? Math.max(...(a.pointsCm ?? []).map((p) => p.x)),
    h: a.heightCm ?? a.diameterCm ?? Math.max(...(a.pointsCm ?? []).map((p) => p.y)),
  };
}

export function bounds(area: AreaDraft) {
  const { w, h } = dimensions(area);
  const rad = (area.rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad)),
    sin = Math.abs(Math.sin(rad));
  const dx = area.shape === 'circle' ? w / 2 : (w * cos + h * sin) / 2;
  const dy = area.shape === 'circle' ? h / 2 : (h * cos + w * sin) / 2;
  const x = area.xCm + w / 2,
    y = area.yCm + h / 2;
  return { left: x - dx, right: x + dx, top: y - dy, bottom: y + dy };
}

// Resize about the same world-space center, including rotated and L-shaped objects.
export function resized(a: Area, width: number, height: number): Partial<Area> {
  const { w, h } = dimensions(a);
  const nw = Math.max(5, width),
    nh = a.shape === 'circle' ? nw : Math.max(5, height);
  const center = { xCm: a.xCm + (w - nw) / 2, yCm: a.yCm + (h - nh) / 2 };
  if (a.shape === 'circle') return { ...center, diameterCm: nw };
  if (a.shape === 'polygon')
    return {
      ...center,
      pointsCm: (a.pointsCm ?? []).map((p) => ({ x: (p.x * nw) / w, y: (p.y * nh) / h })),
    };
  return { ...center, widthCm: nw, heightCm: nh };
}

// Prefer nearby open space that keeps a landscape overview. Never rearrange saved objects.
export function openSpot(areas: Area[], draft: AreaDraft) {
  if (!areas.length) return { xCm: 0, yCm: 0 };
  const occupied = areas.map(bounds),
    { w, h } = dimensions(draft);
  const x = Math.min(...occupied.map((b) => b.left)),
    y = Math.min(...occupied.map((b) => b.top));
  const right = Math.max(...occupied.map((b) => b.right)),
    bottom = Math.max(...occupied.map((b) => b.bottom));
  const gap = 28;
  let best = { xCm: right + gap, yCm: y };
  let score = Infinity;
  for (const box of occupied) {
    for (const [left, top] of [
      [box.right + gap, box.top],
      [box.left, box.bottom + gap],
      [x, box.bottom + gap],
      [box.right + gap, y],
    ] as const) {
      if (
        occupied.some(
          (b) =>
            left < b.right + gap &&
            left + w + gap > b.left &&
            top < b.bottom + gap &&
            top + h + gap > b.top,
        )
      )
        continue;
      const width = Math.max(right, left + w) - x,
        height = Math.max(bottom, top + h) - y;
      const cost = Math.max(width, 1.33 * height) + 0.1 * (width + height);
      if (cost < score) {
        score = cost;
        best = { xCm: left, yCm: top };
      }
    }
  }
  return best;
}
