import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Minus, Plus, Scan, Move } from 'lucide-react';
import { initialView, bounded, projection, zoomAt, type Point, type View } from '@sproutscout/core';
import { Arrows } from './Yard.js';

interface Props {
  w: number;
  h: number;
  children: (scale: number) => ReactNode;
  onTap?: (point: Point, id?: string) => void;
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function Viewport({ w, h, children, onTap }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [view, setView] = useState(initialView);
  const [pan, setPan] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<{
    p: Point;
    view: View;
    id: string | undefined;
    distance: number;
    moved: boolean;
  } | null>(null);
  const last = useRef<{ p: Point; time: number } | null>(null);
  const screen = (v: View) => projection(v, w, h, size.width, size.height);
  const zoom = (factor: number) =>
    setView((v) =>
      zoomAt(v, v.zoom * factor, { x: v.x + w / (2 * v.zoom), y: v.y + h / (2 * v.zoom) }, w, h),
    );
  useEffect(() => {
    const svg = ref.current!;
    const observer = new ResizeObserver(() =>
      setSize({ width: svg.clientWidth, height: svg.clientHeight }),
    );
    observer.observe(svg);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      setView((v) =>
        zoomAt(
          v,
          v.zoom * Math.exp(-event.deltaY * 0.002),
          projection(v, w, h, rect.width, rect.height).toCm({
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
          }),
          w,
          h,
        ),
      );
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      svg.removeEventListener('wheel', wheel);
    };
  }, [w, h]);
  function local(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const [a, b] = pointers.current.values();
    const id =
      (e.target as Element).closest('[data-plant]')?.getAttribute('data-plant') ?? undefined;
    start.current =
      a && b
        ? {
            p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
            view,
            id: undefined,
            distance: distance(a, b),
            moved: true,
          }
        : { p, view, id, distance: 0, moved: false };
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const s = start.current;
    if (!s || !pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const [a, b] = pointers.current.values();
    const proj = screen(s.view);
    if (s.distance && a && b) {
      setView(zoomAt(s.view, (s.view.zoom * distance(a, b)) / s.distance, proj.toCm(s.p), w, h));
      return;
    }
    if (distance(s.p, p) > 4) s.moved = true;
    if (s.moved && !s.id && !s.distance)
      setView(
        bounded(
          {
            zoom: s.view.zoom,
            x: s.view.x + (s.p.x - p.x) / proj.scale,
            y: s.view.y + (s.p.y - p.y) / proj.scale,
          },
          w,
          h,
        ),
      );
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    const s = start.current;
    pointers.current.delete(e.pointerId);
    start.current = null;
    if (!s || s.moved || e.type === 'pointercancel') return;
    const p = local(e),
      cm = screen(view).toCm(p),
      now = performance.now();
    if (
      !s.id &&
      last.current &&
      now - last.current.time < 320 &&
      distance(last.current.p, p) < 24
    ) {
      setView(zoomAt(view, view.zoom * 1.5, cm, w, h));
      last.current = null;
      return;
    }
    last.current = s.id ? null : { p, time: now };
    onTap?.(cm, s.id);
  }
  return (
    <div className="viewport">
      <svg
        ref={ref}
        className="soil"
        role="group"
        aria-label="Bed map"
        viewBox={'0 0 ' + w + ' ' + h}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <g transform={'scale(' + view.zoom + ') translate(' + -view.x + ' ' + -view.y + ')'}>
          {children(screen(view).scale)}
        </g>
      </svg>
      <div className="zoom-tools">
        <button aria-label="Zoom in" onClick={() => zoom(1.5)}>
          <Plus />
        </button>
        <button title="Reset view" aria-label="Reset view" onClick={() => setView(initialView)}>
          {view.zoom === 1 ? <Scan /> : view.zoom.toFixed(1) + '×'}
        </button>
        <button aria-label="Zoom out" onClick={() => zoom(1 / 1.5)}>
          <Minus />
        </button>
        <button aria-label="Pan controls" aria-pressed={pan} onClick={() => setPan(!pan)}>
          <Move />
        </button>
      </div>
      {pan && (
        <div className="pan-tools">
          <Arrows
            move={(dx, dy) =>
              setView(
                bounded(
                  {
                    ...view,
                    x: view.x + (dx * w) / 5 / view.zoom,
                    y: view.y + (dy * h) / 5 / view.zoom,
                  },
                  w,
                  h,
                ),
              )
            }
          />
        </div>
      )}
    </div>
  );
}
