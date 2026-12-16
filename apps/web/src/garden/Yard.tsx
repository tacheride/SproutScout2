import { completionEdits, HarvestSheet } from '../plan/Completion.js';
import { useGardenDate } from './Timeline.js';
import { PlantArt, PlantSymbols, plantKind } from '../PlantArt.js';
import { prepareCatalog, type CatalogPlant } from '../catalog-client.js';
import { calendarToday, occupancy } from '@sproutscout/core';
import { Link } from '@tanstack/react-router';
import { useState, useRef, useEffect } from 'react';
import {
  Plus,
  ArrowRight,
  ChevronRight,
  SlidersHorizontal,
  Check,
  Circle,
  RotateCw,
  Pencil,
  Trash2,
  MoveRight,
  MoveLeft,
  MoveUp,
  MoveDown,
} from 'lucide-react';
import type { Area, Garden, Task } from '@sproutscout/shared';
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
  const [selected, setSelected] = useState(
    () => sessionStorage.getItem('yard-area-' + garden.id) ?? '',
  );
  const [editing, setEditing] = useState(false);
  const [catalog, setCatalog] = useState(new Map<string, CatalogPlant>());
  useEffect(() => {
    void prepareCatalog()
      .then((data) => setCatalog(new Map(data.plants.map((p) => [p.slug, p]))))
      .catch(() => {
        /* The map remains usable without catalog artwork. */
      });
  }, []);
  useEffect(() => {
    if (selected) sessionStorage.setItem('yard-area-' + garden.id, selected);
  }, [selected, garden.id]);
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
  const left = Math.min(...boxes.map((b) => b.x - b.r)) - 40,
    top = Math.min(...boxes.map((b) => b.y - b.r)) - 40;
  const width = Math.max(330, ...boxes.map((b) => b.x + b.r + 40 - left)),
    height = Math.max(340, ...boxes.map((b) => b.y + b.r + 40 - top));
  return (
    <section className="studio yard" data-editing={editing}>
      <div className="bar">
        <div>
          <h1>{garden.name}</h1>
          <small>
            {garden.hardinessZone ? 'Zone ' + garden.hardinessZone + ' · ' : ''}
            {areas.length} {areas.length === 1 ? 'area' : 'areas'}
          </small>
        </div>
        <button className="add-area" onClick={() => setForm('add')}>
          <Plus />
          Add area
        </button>
      </div>
      <div className="yard-workspace">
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
                <path
                  d="M4 9l-2 -4m2 4 2-3m15 16-3-4m3 4 1-3"
                  stroke="#a3d788"
                  opacity=".28"
                  strokeWidth="1.4"
                />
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
              <PlantSymbols id="yard-crop" />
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
                      .map((p) => {
                        const plant = catalog.get(p.plantId);
                        const size = Math.min(
                          w,
                          h,
                          Math.max(12, Math.min(p.spacingCmOverride ?? plant?.spacingCm ?? 22, 46)),
                        );
                        return (
                          <use
                            key={p.id}
                            href={
                              '#yard-crop-' +
                              plantKind(
                                plant ? plant.commonName + ' ' + plant.botanicalName : p.plantId,
                              )
                            }
                            x={(p.xCm ?? 0) - size / 2}
                            y={(p.yCm ?? 0) - size / 2}
                            width={size}
                            height={size}
                          />
                        );
                      })}
                  </g>
                  <g
                    transform={
                      'translate(' +
                      w / 2 +
                      ' ' +
                      h / 2 +
                      ') scale(' +
                      Math.max(width, height) / 360 +
                      ')'
                    }
                    pointerEvents="none"
                  >
                    <rect
                      x={-Math.min(125, a.name.length * 3.65 + 11)}
                      y={-14}
                      width={Math.min(250, a.name.length * 7.3 + 22)}
                      height={28}
                      rx={13}
                      fill={active?.id === a.id ? '#acf6cd' : '#13231d'}
                    />
                    <text
                      x={0}
                      y={0}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontWeight="700"
                      fontSize="12"
                      fill={active?.id === a.id ? '#0d3427' : '#f6fff6'}
                    >
                      {a.name.length > 28 ? a.name.slice(0, 27) + '…' : a.name}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        )}
        <div className="yard-side">
          {active && (
            <div className="garden-form area-summary">
              <div className="bar">
                <select
                  aria-label="Selected area"
                  value={active.id}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  className="icon"
                  aria-label="Edit layout"
                  aria-expanded={editing}
                  onClick={() => setEditing(!editing)}
                >
                  {editing ? <Check /> : <SlidersHorizontal />}
                </button>
              </div>
              <small>
                {describe(active, metric)}
                {editing ? ' · ' + active.rotationDeg + '°' : ''}
              </small>
              <Link className="primary" to="/garden/area/$id" params={{ id: active.id }}>
                {active.kind === 'bed' ? 'Open bed' : 'Open area'}
                <ArrowRight />
              </Link>
              {editing && (
                <div className="layout-tools">
                  <small>Drag an area or move it one foot at a time.</small>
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
                        edit(
                          active,
                          { rotationDeg: (active.rotationDeg + 15) % 360 },
                          'Area rotated',
                        )
                      }
                    >
                      <RotateCw />
                    </button>
                  </div>
                  <div className="row">
                    <button onClick={() => setForm('edit')}>
                      <Pencil />
                      Edit
                    </button>
                    <button
                      className="icon"
                      aria-label="Remove area"
                      onClick={() =>
                        edit(active, { deletedAt: new Date().toISOString() }, 'Area removed')
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <Today metric={metric} garden={garden} areas={areas} catalog={catalog} />
          <div className="yard-history">
            <HistoryTools />
          </div>
        </div>
      </div>
    </section>
  );
}
function Today({
  metric,
  garden,
  areas,
  catalog,
}: {
  garden: Garden;
  areas: Area[];
  metric: boolean;
  catalog: Map<string, CatalogPlant>;
}) {
  const tasks = useSyncedRows('tasks');
  const plantings = useSyncedRows('plantings');
  const [today, refresh] = useState(() => calendarToday(garden.timezone));
  useEffect(() => {
    const timer = setInterval(() => refresh(calendarToday(garden.timezone)), 60000);
    return () => clearInterval(timer);
  }, [garden.timezone]);
  const [harvest, setHarvest] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function finish(task: Task, weights?: Map<string, number>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const edits = completionEdits(
        [task],
        today,
        (t) => t.areaId ?? plantings?.find((row) => row.id === t.plantingId)?.areaId ?? null,
        weights,
      );
      await change('Task completed', edits);
      setHarvest(null);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  const due = tasks
    ?.filter(
      (t) =>
        t.gardenId === garden.id &&
        !t.deletedAt &&
        !t.recurrence &&
        (!t.areaId || areas.some((a) => a.id === t.areaId)) &&
        !t.completedAt &&
        t.dueDate <= today &&
        (!t.snoozedUntil || calendarToday(garden.timezone, new Date(t.snoozedUntil)) <= today),
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
  const byPlanting = new Map(plantings?.map((row) => [row.id, row]));
  const groups = new Map<string, { task: Task; count: number }>();
  for (const task of due ?? []) {
    const row = task.plantingId && byPlanting.get(task.plantingId);
    const key = row
      ? JSON.stringify([row.areaId, row.plantId, task.type, task.title, task.dueDate])
      : task.id;
    const group = groups.get(key);
    if (group) group.count++;
    else if (groups.size < 3) groups.set(key, { task, count: 1 });
  }
  return (
    <section className="yard-today">
      <div className="bar">
        <h2>Today</h2>
        <Link to="/plan">
          All tasks <ChevronRight />
        </Link>
      </div>
      {harvest && (
        <HarvestSheet
          tasks={[harvest]}
          metric={metric}
          busy={busy}
          error={failed ? 'Could not complete harvest. Please retry.' : ''}
          close={() => setHarvest(null)}
          save={(weights) => void finish(harvest, weights)}
        />
      )}
      {!due ? (
        <small>Loading tasks…</small>
      ) : due.length === 0 ? (
        <small>You're caught up for today.</small>
      ) : (
        Array.from(groups.values()).map(({ task: t, count }) => {
          const row = t.plantingId ? byPlanting.get(t.plantingId) : undefined;
          const area = areas.find((a) => a.id === (row?.areaId ?? t.areaId));
          const plant = row && catalog.get(row.plantId);
          return (
            <div className="today-item" key={t.id}>
              <button
                aria-label={
                  count > 1
                    ? `Complete one of ${count} tasks for ${t.title}`
                    : 'Complete ' + t.title
                }
                disabled={busy}
                className="icon"
                onClick={() => {
                  setFailed(false);
                  if (t.type === 'harvest') setHarvest(t);
                  else void finish(t);
                }}
              >
                <Circle />
              </button>
              <Link className="yard-task" to="/plan" search={{ task: t.id }}>
                <span>
                  {t.title}
                  <small>
                    {[
                      count > 1 && `${count} left`,
                      t.dueDate < today ? 'Due ' + t.dueDate : 'Today',
                      area?.name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {plant ? (
                  <PlantArt plant={plant.commonName + ' ' + plant.botanicalName} />
                ) : (
                  <ChevronRight />
                )}
              </Link>
            </div>
          );
        })
      )}
    </section>
  );
}
