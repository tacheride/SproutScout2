import { GardenEdge, YardDefs } from './YardArt.js';
import { dimensions, bounds } from './landscape.js';
import { useState, useRef } from 'react';
import type { Area } from '@sproutscout/shared';
import type { useYardCrops } from './useYardCrops.js';

export function YardMap({
  areas,
  growing,
  editing,
  active,
  setSelected,
  crops,
  wholeYard,
  setWholeYard,
  edit,
}: {
  areas: Area[];
  growing: Area[];
  editing: boolean;
  active: Area | undefined;
  setSelected: (id: string) => void;
  crops: ReturnType<typeof useYardCrops>['crops'];
  wholeYard: boolean;
  setWholeYard: (value: boolean) => void;
  edit: (area: Area, patch: Partial<Area>) => void;
}) {
  const [preview, setPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const origin = useRef<{ x: number; y: number; scale: number } | null>(null);
  const canFocus = growing.length > 0 && growing.length < areas.length;
  const focused = canFocus && !wholeYard;
  const boxes = (focused ? growing : areas).map(bounds);
  const x0 = Math.min(...boxes.map((b) => b.left)),
    x1 = Math.max(...boxes.map((b) => b.right));
  const y0 = Math.min(...boxes.map((b) => b.top)),
    y1 = Math.max(...boxes.map((b) => b.bottom));
  const pad = Math.max(8, Math.max(x1 - x0, y1 - y0) * (editing ? 0.17 : 0.045));
  const left = x0 - pad,
    top = y0 - pad,
    width = x1 - x0 + 2 * pad,
    height = y1 - y0 + 2 * pad;
  return (
    <div className="yard-viewport">
      <div className="yard-frame">
        <svg
          className="yard-map"
          aria-label="Yard map"
          viewBox={[left, top, width, height].join(' ')}
        >
          <YardDefs />
          <rect
            x={left - width * 3}
            y={top - height * 3}
            width={width * 7}
            height={height * 7}
            fill="url(#lawn)"
          />
          {[...areas]
            .sort((a, b) => Number(growing.includes(a)) - Number(growing.includes(b)))
            .map((a) => {
              const ground = a.kind === 'bed' && a.bedType === 'ground';
              const { w, h } = dimensions(a);
              const x = preview && a.id === preview.id ? preview.x : a.xCm,
                y = preview && a.id === preview.id ? preview.y : a.yCm;
              const fill = {
                tree: 'url(#canopy)',
                bed: 'url(#earth)',
                pot: 'url(#earth)',
                structure: 'url(#shingles)',
                path: 'url(#pavers)',
              }[a.kind];
              return (
                <g
                  key={a.id}
                  transform={'translate(' + x + ' ' + y + ')'}
                  role="button"
                  tabIndex={0}
                  aria-label={'Select ' + a.name}
                  data-bed={a.kind === 'bed' ? (a.bedType ?? 'raised') : undefined}
                  aria-pressed={active?.id === a.id}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(a.id);
                    }
                  }}
                  onClick={() => setSelected(a.id)}
                  onPointerDown={(e) => {
                    if (!editing) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setSelected(a.id);
                    origin.current = {
                      x: e.clientX,
                      y: e.clientY,
                      scale: e.currentTarget.getScreenCTM()?.a ?? 1,
                    };
                  }}
                  onPointerMove={(e) => {
                    const o = origin.current;
                    if (o && e.currentTarget.hasPointerCapture(e.pointerId))
                      setPreview({
                        id: a.id,
                        x: a.xCm + (e.clientX - o.x) / o.scale,
                        y: a.yCm + (e.clientY - o.y) / o.scale,
                      });
                  }}
                  onPointerCancel={() => {
                    setPreview(null);
                    origin.current = null;
                  }}
                  onPointerUp={() => {
                    if (preview?.id === a.id && Math.hypot(x - a.xCm, y - a.yCm) > 1)
                      edit(a, { xCm: x, yCm: y });
                    setPreview(null);
                    origin.current = null;
                  }}
                >
                  <g
                    transform={'rotate(' + a.rotationDeg + ' ' + w / 2 + ' ' + h / 2 + ')'}
                    fill={fill}
                    stroke={
                      a.kind === 'path'
                        ? '#a18a60'
                        : a.kind === 'tree'
                          ? '#39643a'
                          : a.kind === 'pot'
                            ? '#db8057'
                            : a.kind === 'structure'
                              ? '#894c39'
                              : '#b57b52'
                    }
                    className={active?.id === a.id ? 'yard-selected' : undefined}
                    strokeWidth={ground ? 3 : 6}
                    strokeDasharray={ground ? '4 3' : undefined}
                    strokeLinejoin="round"
                  >
                    {a.shape === 'circle' ? (
                      <circle id={'yard-outline-' + a.id} r={w / 2} cx={w / 2} cy={h / 2} />
                    ) : a.shape === 'polygon' ? (
                      <polygon
                        id={'yard-outline-' + a.id}
                        points={a.pointsCm?.map((p) => p.x + ',' + p.y).join(' ')}
                      />
                    ) : (
                      <rect id={'yard-outline-' + a.id} width={w} height={h} rx="7" />
                    )}
                    {a.kind === 'tree' && (
                      <use
                        stroke="none"
                        href="#tree-crown"
                        width={w}
                        height={h}
                        pointerEvents="none"
                      />
                    )}
                    {!ground &&
                      a.shape === 'rect' &&
                      a.kind === 'bed' &&
                      [0, 1, 2, 3].map((i) => (
                        <rect
                          key={i}
                          x={i % 2 ? w - 4 : 1}
                          y={i < 2 ? 1 : h - 4}
                          width="3"
                          height="3"
                          rx="1"
                          fill="#f8c996"
                          stroke="none"
                        />
                      ))}
                    {a.kind === 'structure' && a.shape === 'rect' && (
                      <path d={`M2 ${h / 2}H${w - 2}`} stroke="#ffba82" strokeWidth="5" />
                    )}
                    <clipPath id={'yard-clip-' + a.id}>
                      <use href={'#yard-outline-' + a.id} />
                    </clipPath>
                    <g clipPath={'url(#yard-clip-' + a.id + ')'}>
                      {(crops.get(a.id) ?? []).map((p, i) => {
                        if (p.art.length)
                          return p.ghost ? null : (
                            <g key={p.id} pointerEvents="none">
                              {p.art.map(({ x, y, size }, j) => (
                                <use
                                  key={j}
                                  data-crop={p.name}
                                  href={'#yard-crop-' + p.kind}
                                  x={x - size / 2}
                                  y={y - size / 2}
                                  width={size}
                                  height={size}
                                />
                              ))}
                            </g>
                          );
                        const size = Math.min(w, h, Math.max(5, p.size * 0.98));
                        return (
                          <use
                            key={p.id}
                            data-crop={p.name}
                            data-ghost={p.ghost}
                            href={'#yard-crop-' + p.kind}
                            transform={`translate(${p.x} ${p.y}) rotate(${(i * 29) % 360})`}
                            x={-size / 2}
                            y={-size / 2}
                            width={size}
                            height={size}
                            opacity={p.ghost ? 0.35 : p.dormant ? 0.62 : 1}
                            pointerEvents="none"
                          />
                        );
                      })}
                    </g>
                  </g>
                </g>
              );
            })}
        </svg>
        <GardenEdge />
        <GardenEdge bottom />
      </div>
      {canFocus && (
        <div className="yard-views" role="group" aria-label="Map view">
          <button aria-pressed={focused} onClick={() => setWholeYard(false)}>
            Growing areas
          </button>
          <button aria-pressed={!focused} onClick={() => setWholeYard(true)}>
            Whole yard
          </button>
        </div>
      )}
    </div>
  );
}
