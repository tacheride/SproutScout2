import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from 'react';
import { Minus, Plus, Scan, Move } from 'lucide-react';
import { initialView, bounded, projection, zoomAt, type Point, type View } from '@sproutscout/core';
import { Arrows } from './AreaControls.js';

interface Props {
  w: number;
  h: number;
  children: (scale: number) => ReactNode;
  onTap?: (point: Point, id?: string) => void;
  onPickup?: (id: string) => void;
  onDragPlant?: (id: string, point: Point, commit: boolean) => void;
  onCancelDrag?: () => void;
}
type MapPointerEvent = PointerEvent<SVGSVGElement>;
type PlantHit = { id: string; center: Point | undefined };
interface Gesture {
  p: Point;
  view: View;
  id?: string;
  pinchDistance?: number;
  moved: boolean;
  holdTimer?: number;
  drag?: { id: string; anchor: Point; offset: Point };
}

const holdMs = 250;
const moveThresholdPx = 4;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function hitPlant(event: MapPointerEvent, point: Point): PlantHit | undefined {
  const target = (event.target as Element).closest('[data-plant]');
  if (!target) return;
  const id = target.getAttribute('data-plant');
  if (!id) return;

  // Canvas places each plant group's origin at its center. Pick the closest
  // center among overlapping targets, preserving paint order on a tie.
  let closest: PlantHit = { id, center: undefined };
  let nearestDistance = Infinity;
  const svg = event.currentTarget;
  const examined = new Set<Element>();
  const hits = svg.ownerDocument.elementsFromPoint?.(event.clientX, event.clientY) ?? [];
  for (const hit of [target, ...hits]) {
    const marker = hit.closest<SVGGraphicsElement>('g[data-plant]');
    if (!marker || examined.has(marker) || !svg.contains(marker)) continue;
    examined.add(marker);
    const markerId = marker.getAttribute('data-plant');
    const transform = marker.getScreenCTM?.();
    if (!markerId || !transform) continue;
    const dx = transform.e - event.clientX;
    const dy = transform.f - event.clientY;
    const squaredDistance = dx * dx + dy * dy;
    if (squaredDistance >= nearestDistance) continue;
    nearestDistance = squaredDistance;
    closest = { id: markerId, center: { x: point.x + dx, y: point.y + dy } };
  }
  return closest;
}

function clearHold(gesture: Gesture) {
  window.clearTimeout(gesture.holdTimer);
  delete gesture.holdTimer;
}

function viewTransform(view: View) {
  return 'scale(' + view.zoom + ') translate(' + -view.x + ' ' + -view.y + ')';
}

export function Viewport({ w, h, children, onTap, onPickup, onDragPlant, onCancelDrag }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  // Pan only translates the existing scene. React needs to render the layers
  // again on zoom, when their screen-space labels and hit targets change size.
  const scene = useRef<SVGGElement>(null);
  const camera = useRef(initialView);
  const [magnification, setMagnification] = useState(initialView.zoom);
  const setView = useCallback((update: View | ((current: View) => View)) => {
    const current = camera.current;
    const next = typeof update === 'function' ? update(current) : update;
    if (next.x === current.x && next.y === current.y && next.zoom === current.zoom) return;
    camera.current = next;
    scene.current?.setAttribute('transform', viewTransform(next));
    if (next.zoom !== current.zoom) setMagnification(next.zoom);
  }, []);
  const [pan, setPan] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef<Gesture | null>(null);
  const last = useRef<{ p: Point; time: number } | null>(null);
  const callbacks = useRef({ onPickup, onDragPlant, onCancelDrag });
  useLayoutEffect(() => {
    callbacks.current = { onPickup, onDragPlant, onCancelDrag };
  }, [onPickup, onDragPlant, onCancelDrag]);
  useLayoutEffect(
    () => () => {
      const gesture = start.current;
      if (!gesture) return;
      start.current = null;
      clearHold(gesture);
      if (gesture.drag) callbacks.current.onCancelDrag?.();
    },
    [],
  );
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
  }, [w, h, setView]);
  function local(e: MapPointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function beginPinch(a: Point, b: Point) {
    const previous = start.current;
    start.current = {
      p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      view: camera.current,
      pinchDistance: distance(a, b),
      moved: true,
    };
    last.current = null;
    if (!previous) return;
    clearHold(previous);
    if (previous.drag) callbacks.current.onCancelDrag?.();
  }
  function dragPoint(drag: NonNullable<Gesture['drag']>, p: Point) {
    const point = screen(camera.current).toCm(p);
    return { x: point.x + drag.offset.x, y: point.y + drag.offset.y };
  }
  function down(e: MapPointerEvent) {
    if (e.button !== 0) return;
    const p = local(e);
    const hit = pointers.current.size === 0 ? hitPlant(e, p) : undefined;
    const pointerId = e.pointerId;
    e.currentTarget.setPointerCapture(pointerId);
    pointers.current.set(pointerId, p);
    const [a, b] = pointers.current.values();
    if (a && b) {
      beginPinch(a, b);
      return;
    }
    const gesture: Gesture = { p, view: camera.current, moved: false };
    start.current = gesture;
    if (!hit) return;
    gesture.id = hit.id;
    if (!onPickup || !onDragPlant) return;
    const proj = screen(gesture.view);
    gesture.holdTimer = window.setTimeout(() => {
      delete gesture.holdTimer;
      const anchor = pointers.current.get(pointerId);
      const { onPickup, onDragPlant } = callbacks.current;
      if (start.current !== gesture || !anchor || gesture.moved || !onPickup || !onDragPlant)
        return;
      const center = proj.toCm(hit.center ?? p);
      const grab = proj.toCm(anchor);
      gesture.drag = { id: hit.id, anchor, offset: { x: center.x - grab.x, y: center.y - grab.y } };
      last.current = null;
      navigator.vibrate?.(20);
      onPickup(hit.id);
    }, holdMs);
  }
  function move(e: MapPointerEvent) {
    const s = start.current;
    if (!s || !pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (s.drag) {
      if (distance(s.drag.anchor, p) > moveThresholdPx) s.moved = true;
      if (s.moved) onDragPlant?.(s.drag.id, dragPoint(s.drag, p), false);
      return;
    }
    const proj = screen(s.view);
    if (s.pinchDistance !== undefined) {
      const [a, b] = pointers.current.values();
      if (s.pinchDistance && a && b)
        setView(
          zoomAt(s.view, (s.view.zoom * distance(a, b)) / s.pinchDistance, proj.toCm(s.p), w, h),
        );
      return;
    }
    if (!s.moved && distance(s.p, p) > moveThresholdPx) {
      s.moved = true;
      clearHold(s);
      last.current = null;
    }
    if (s.moved)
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
  function finish(e: MapPointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    const s = start.current;
    const [a, b] = pointers.current.values();
    if (a && b) {
      beginPinch(a, b);
      return;
    }
    start.current = null;
    if (!s) return;
    clearHold(s);
    const p = local(e);
    if (s.drag) {
      if (
        e.type === 'pointerup' &&
        onDragPlant &&
        (s.moved || distance(s.drag.anchor, p) > moveThresholdPx)
      ) {
        onDragPlant(s.drag.id, dragPoint(s.drag, p), true);
      } else {
        callbacks.current.onCancelDrag?.();
      }
      return;
    }
    if (e.type !== 'pointerup' || s.moved || distance(s.p, p) > moveThresholdPx) return;
    const cm = screen(camera.current).toCm(p);
    const now = performance.now();
    if (
      !s.id &&
      last.current &&
      now - last.current.time < 320 &&
      distance(last.current.p, p) < 24
    ) {
      setView((v) => zoomAt(v, v.zoom * 1.5, cm, w, h));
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
        onLostPointerCapture={finish}
        onContextMenu={(event) => {
          if (start.current?.id) event.preventDefault();
        }}
      >
        <g
          ref={scene}
          style={magnification > 1 ? { willChange: 'transform' } : undefined}
          transform={viewTransform(initialView)}
        >
          {children(screen({ ...initialView, zoom: magnification }).scale)}
        </g>
      </svg>
      <div className="zoom-tools">
        <button aria-label="Zoom in" onClick={() => zoom(1.5)}>
          <Plus />
        </button>
        <button title="Reset view" aria-label="Reset view" onClick={() => setView(initialView)}>
          {magnification === 1 ? <Scan /> : magnification.toFixed(1) + '×'}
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
              setView((view) =>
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
