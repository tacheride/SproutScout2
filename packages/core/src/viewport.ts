import type { Point } from './geometry.js';
export interface View {
  x: number;
  y: number;
  zoom: number;
}
export const initialView: View = { x: 0, y: 0, zoom: 1 };
export function bounded(view: View, w: number, h: number) {
  const zoom = Math.min(8, Math.max(1, view.zoom));
  const limit = (n: number, size: number) => Math.max(0, Math.min(n, size - size / zoom));
  return { zoom, x: limit(view.x, w), y: limit(view.y, h) };
}
export function zoomAt(view: View, zoom: number, p: Point, w: number, h: number) {
  const factor = view.zoom / Math.min(8, Math.max(1, zoom));
  return bounded(
    { zoom, x: p.x - (p.x - view.x) * factor, y: p.y - (p.y - view.y) * factor },
    w,
    h,
  );
}
export function projection(view: View, w: number, h: number, pxWidth: number, pxHeight: number) {
  const scale = Math.min(pxWidth / w, pxHeight / h) * view.zoom;
  const left = (pxWidth - (w * scale) / view.zoom) / 2 - view.x * scale;
  const top = (pxHeight - (h * scale) / view.zoom) / 2 - view.y * scale;
  return {
    scale,
    toCm: ({ x, y }: Point) => ({ x: (x - left) / scale, y: (y - top) / scale }),
    toScreen: ({ x, y }: Point) => ({ x: x * scale + left, y: y * scale + top }),
  };
}
