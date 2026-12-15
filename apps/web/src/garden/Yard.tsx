import { useGardenDate } from './Timeline.js';
import { occupancy } from '@sproutscout/core';
import { Link } from '@tanstack/react-router';
import { useState, useRef } from 'react';
import {
  Plus,
  RotateCw,
  Pencil,
  Trash2,
  MoveRight,
  MoveLeft,
  MoveUp,
  MoveDown,
} from 'lucide-react';
import type { Area, Garden } from '@sproutscout/shared';
import { newId, useSyncedRows, type AreaDraft } from '@sproutscout/local-db';
import { formatLength } from '@sproutscout/core';
import { AreaForm, sunlight } from './AreaForm.js';
import { HistoryTools, change } from './history.js';

export function dimensions(a: Area) {
  return {
    w: a.widthCm ?? a.diameterCm ?? Math.max(...(a.pointsCm ?? []).map((p) => p.x)),
    h: a.heightCm ?? a.diameterCm ?? Math.max(...(a.pointsCm ?? []).map((p) => p.y)),
  };
}
export function describe(a: Area, metric: boolean) {
  const { w, h } = dimensions(a);
  const fmt = (v: number) =>
    metric ? +v.toFixed(1) + ' cm' : formatLength(v).replace(' ft 0 in', ' ft');
  return (a.shape === 'circle' ? 'Ø ' + fmt(w) : fmt(w) + ' × ' + fmt(h)) + ' · ' + sunlight[a.sun];
}
export function Arrows({ move }: { move: (dx: number, dy: number) => void }) {
  return (
    <div className="row">
      {(
        [
          [MoveLeft, 'left', -1, 0],
          [MoveUp, 'up', 0, -1],
          [MoveDown, 'down', 0, 1],
          [MoveRight, 'right', 1, 0],
        ] as const
      ).map(([Icon, label, x, y]) => (
        <button
          className="icon"
          key={label}
          aria-label={'Move ' + label}
          onClick={() => move(x, y)}
        >
          <Icon />
        </button>
      ))}
    </div>
  );
}
export function Yard({ garden, metric }: { garden: Garden; metric: boolean }) {
  const rows = useSyncedRows('areas');
  const date = useGardenDate(garden);
  const plants = useSyncedRows('plantings')?.filter((row) => {
    const interval = occupancy(row);
    return !interval || (date >= interval.start && date <= interval.end);
  });
  const areas = rows?.filter((a) => a.gardenId === garden.id && !a.deletedAt) ?? [];
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState<'add' | 'edit' | null>(null);
  const [preview, setPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const origin = useRef<{ x: number; y: number; scale: number } | null>(null);
  const active = areas.find((a) => a.id === selected) ?? areas[0];
  if (!rows) return <p>Loading areas…</p>;
  const save = async (patch: AreaDraft) => {
    const id = form === 'edit' && active ? active.id : newId();
    const fields: Partial<AreaDraft> = { ...patch };
    if (form === 'edit') {
      delete fields.rotationDeg;
      delete fields.xCm;
      delete fields.yCm;
    }
    const x = areas.reduce((max, a) => Math.max(max, a.xCm + dimensions(a).w + 45), 0);
    await change(form === 'edit' ? 'Area updated' : 'Area added', [
      {
        table: 'areas',
        id,
        patch: { ...fields, gardenId: garden.id, ...(form === 'add' ? { xCm: x } : {}) },
      },
    ]);
    setSelected(id);
    setForm(null);
  };
  if (form)
    return (
      <section className="studio setup">
        <h1>{form === 'edit' ? 'Edit area' : 'Add to yard'}</h1>
        <AreaForm
          {...(form === 'edit' && active ? { initial: active } : {})}
          metric={metric}
          save={save}
          back={() => setForm(null)}
        />
      </section>
    );
  function edit(area: Area, patch: Partial<Area>, label = 'Area moved') {
    void change(label, [{ table: 'areas', id: area.id, patch }]);
  }
  const boxes = areas.map((a) => {
    const { w, h } = dimensions(a),
      r = Math.hypot(w, h) / 2;
    return { x: a.xCm + w / 2, y: a.yCm + h / 2, r };
  });
  const left = Math.min(0, ...boxes.map((b) => b.x - b.r)) - 40,
    top = Math.min(0, ...boxes.map((b) => b.y - b.r)) - 40;
  const width = Math.max(330, ...boxes.map((b) => b.x + b.r + 40 - left)),
    height = Math.max(340, ...boxes.map((b) => b.y + b.r + 40 - top));
  return (
    <section className="studio yard">
      <div className="bar">
        <div>
          <p className="eyebrow">Yard map · {areas.length} areas</p>
          <h1>{garden.name}</h1>
        </div>
        <button className="primary" onClick={() => setForm('add')}>
          <Plus />
          Add area
        </button>
      </div>
      {areas.length === 0 ? (
        <p>Add your first bed, pot, tree or path to start mapping.</p>
      ) : (
        <svg
          className="yard-map"
          aria-label="Yard map"
          viewBox={[left, top, width, height].join(' ')}
        >
          <defs>
            <pattern id="lawn" width="30.48" height="30.48" patternUnits="userSpaceOnUse">
              <circle r="1.45" cx="2" cy="2" fill="#acc4a54d" />
            </pattern>
            <pattern id="earth" width="24" height="25" patternUnits="userSpaceOnUse">
              <rect width="24" height="25" fill="#4b3326" />
              <path
                d="M3 7l4 -1M14 18l3 2M19 4l1 1"
                stroke="#987051"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </pattern>
            <radialGradient id="canopy">
              <stop stopColor="#98bc4d" />
              <stop offset="1" stopColor="#255336" />
            </radialGradient>
          </defs>
          <rect x={left} y={top} width={width} height={height} fill="url(#lawn)" />
          {areas.map((a) => {
            const { w, h } = dimensions(a);
            const x = a.id === preview?.id ? preview.x : a.xCm,
              y = a.id === preview?.id ? preview.y : a.yCm;
            const fill = {
              tree: 'url(#canopy)',
              bed: 'url(#earth)',
              pot: 'url(#earth)',
              structure: '#876443',
              path: '#858478',
            }[a.kind];
            return (
              <g
                key={a.id}
                transform={'translate(' + x + ' ' + y + ')'}
                role="button"
                tabIndex={0}
                aria-label={'Select ' + a.name}
                aria-pressed={active?.id === a.id}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelected(a.id);
                  }
                }}
                onPointerDown={(e) => {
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
                  stroke={active?.id === a.id ? '#93f5cd' : '#c28b57'}
                  strokeWidth="6"
                  strokeLinejoin="round"
                >
                  {a.shape === 'circle' ? (
                    <circle r={w / 2} cx={w / 2} cy={h / 2} />
                  ) : a.shape === 'polygon' ? (
                    <polygon points={a.pointsCm?.map((p) => p.x + ',' + p.y).join(' ')} />
                  ) : (
                    <rect width={w} height={h} rx="7" />
                  )}
                  {plants
                    ?.filter((p) => p.areaId === a.id && !p.deletedAt)
                    .map((p) => (
                      <circle
                        key={p.id}
                        cx={p.xCm ?? 0}
                        cy={p.yCm ?? 0}
                        r={6}
                        stroke="#356736"
                        strokeWidth={1}
                        fill="#94bc54"
                      />
                    ))}
                </g>
                <text
                  x={w / 2}
                  y={h / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontWeight="700"
                  fontSize={Math.max(width, height) / 26}
                  stroke="#152a20"
                  strokeWidth={Math.max(width, height) / 65}
                  paintOrder="stroke"
                  fill="white"
                >
                  {a.name}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      {active && (
        <div className="garden-form">
          <div className="bar">
            <label>
              Selected area
              <select value={active.id} onChange={(e) => setSelected(e.target.value)}>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <HistoryTools />
          </div>
          <p>
            {describe(active, metric)} · {active.rotationDeg}°
          </p>
          <div className="row">
            <Arrows
              move={(dx, dy) =>
                edit(active, { xCm: active.xCm + dx * 30.48, yCm: active.yCm + dy * 30.48 })
              }
            />
            <button
              className="icon"
              aria-label="Rotate area"
              onClick={() =>
                edit(active, { rotationDeg: (active.rotationDeg + 15) % 360 }, 'Area rotated')
              }
            >
              <RotateCw />
            </button>
          </div>
          <div className="row">
            <Link className="primary" to="/garden/area/$id" params={{ id: active.id }}>
              Open area
            </Link>
            <button onClick={() => setForm('edit')}>
              <Pencil />
              Edit
            </button>
            <button
              className="icon"
              aria-label="Remove area"
              onClick={() => edit(active, { deletedAt: new Date().toISOString() }, 'Area removed')}
            >
              <Trash2 />
            </button>
          </div>
        </div>
      )}
      {!active && <HistoryTools />}
    </section>
  );
}
