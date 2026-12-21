import { hasPlans, blockArt, memberships } from './blockGeometry.js';
import { completionEdits, HarvestSheet } from '../plan/Completion.js';
import { useGardenDate } from './Timeline.js';
import { GardenEdge, YardDefs } from './YardArt.js';
import {
  dimensions,
  bounds,
  openSpot,
  resized,
  landscape,
  nextName,
  presets,
  type Preset,
} from './landscape.js';
import { PlantArt, plantKind } from '../PlantArt.js';
import { prepareCatalog, resolvePlants, type CatalogPlant } from '../catalog-client.js';
import { calendarToday, seasonState } from '@sproutscout/core';
import { Link } from '@tanstack/react-router';
import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Plus,
  Minus,
  Trees,
  Footprints,
  House,
  Flower2 as Pot,
  Sun,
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
import {
  useHousehold,
  useHouseholdOverrides,
  newId,
  useSyncedRows,
  type AreaDraft,
} from '@sproutscout/local-db';
import { formatLength } from '@sproutscout/core';
import { AreaForm, sunlight } from './AreaForm.js';
import { HistoryTools, change } from './history.js';

export { dimensions };
export function describe(a: Area, metric: boolean) {
  const { w, h } = dimensions(a);
  const fmt = (v: number) =>
    metric ? +v.toFixed(1) + ' cm' : formatLength(v).replace(' ft 0 in', ' ft');
  const style =
    a.kind === 'bed' ? (a.bedType === 'ground' ? 'Ground bed · ' : 'Raised bed · ') : '';
  return (
    style +
    (a.shape === 'circle' ? 'Ø ' + fmt(w) : fmt(w) + ' × ' + fmt(h)) +
    (a.sun === 'unknown' ? '' : ' · ' + sunlight[a.sun])
  );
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
  const plants = useSyncedRows('plantings');
  const overrides = useHouseholdOverrides();
  const areas = rows?.filter((a) => a.gardenId === garden.id && !a.deletedAt) ?? [];
  const [selected, setSelected] = useState(
    () => sessionStorage.getItem('yard-area-' + garden.id) ?? '',
  );
  const [editing, setEditing] = useState(false);
  const [data, setData] = useState<CatalogPlant[]>([]);
  const catalog = useMemo(
    () => new Map(resolvePlants(data, overrides).map((p) => [p.slug, p])),
    [data, overrides],
  );
  const crops = useMemo(() => {
    const layouts = new Map(
      (rows ?? []).filter(hasPlans).map((area) => [area.id, { area, members: memberships(area) }]),
    );
    const byArea = new Map<
      string,
      Array<{
        id: string;
        name: string;
        botanical: string;
        quantity: number;
        art: ReturnType<typeof blockArt>;
        kind: string;
        x: number;
        y: number;
        size: number;
        ghost: boolean;
        dormant: boolean;
      }>
    >();
    for (const p of plants ?? []) {
      if (p.deletedAt || p.xCm === null || p.yCm === null) continue;
      const layout = layouts.get(p.areaId);
      const member = layout?.members.get(p.id);
      const plant = catalog.get(p.plantId);
      const name = plant?.commonName ?? p.plantId;
      const list = byArea.get(p.areaId) ?? [];
      list.push({
        id: p.id,
        name,
        quantity: p.quantity,
        art: layout && member ? blockArt(layout.area, member.index, p.quantity) : [],
        botanical: plant?.botanicalName ?? '',
        kind: plantKind(name + ' ' + (plant?.botanicalName ?? '')),
        x: p.xCm,
        y: p.yCm,
        size: p.spacingCmOverride ?? plant?.spacingCm ?? 22,
        ...seasonState(p, plant?.lifeCycle === 'perennial', date),
      });
      byArea.set(p.areaId, list);
    }
    for (const list of byArea.values()) list.sort((a, b) => Number(b.ghost) - Number(a.ghost));
    return byArea;
  }, [plants, catalog, date, rows]);
  const [adding, add] = useState(false);
  const [failedAdd, failAdd] = useState(false);
  useEffect(() => {
    void prepareCatalog()
      .then((snapshot) => setData(snapshot.plants))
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
  const [wholeYard, setWholeYard] = useState(false);
  const active = areas.find((a) => a.id === selected) ?? areas[0];
  const selectedCrops = active ? (crops.get(active.id) ?? []) : [];
  if (!rows) return <p>Loading areas…</p>;
  const save = async (patch: AreaDraft) => {
    const id = form === 'edit' && active ? active.id : newId();
    const fields: Partial<Area> = { ...patch };
    if (form === 'edit') {
      if (active && hasPlans(active)) {
        if (
          patch.shape !== active.shape ||
          patch.kind !== active.kind ||
          Math.abs(dimensions(active).w - dimensions(patch).w) > 0.01 ||
          Math.abs(dimensions(active).h - dimensions(patch).h) > 0.01
        )
          throw new RangeError(
            'Clear assigned Garden Blocks before resizing or changing this growing area.',
          );
      } else if (active?.blocks) fields.blocks = null;
      delete fields.rotationDeg;
      delete fields.xCm;
      delete fields.yCm;
    }
    await change(form === 'edit' ? 'Area updated' : 'Area added', [
      {
        table: 'areas',
        id,
        patch: {
          ...fields,
          gardenId: garden.id,
          ...(form === 'add' ? openSpot(areas, patch) : {}),
        },
      },
    ]);
    setSelected(id);
    setForm(null);
  };
  async function quickAdd(kind: Preset) {
    if (adding) return;
    add(true);
    failAdd(false);
    try {
      await save(landscape(kind, areas));
      setEditing(true);
      if (kind !== 'pot') setWholeYard(true);
    } catch {
      failAdd(true);
    } finally {
      add(false);
    }
  }
  if (form)
    return (
      <section className="studio setup">
        <h1>{form === 'edit' ? 'Edit area' : 'Add to yard'}</h1>
        {form === 'add' && (
          <section className="quick-landscape">
            <h2>Place on map</h2>
            <div>
              {(
                [
                  ['tree', Trees],
                  ['path', Footprints],
                  ['structure', House],
                  ['pot', Pot],
                ] as const
              ).map(([kind, Icon]) => (
                <button
                  key={kind}
                  disabled={adding}
                  onClick={() => void quickAdd(kind)}
                  aria-label={'Place ' + kind}
                >
                  <Icon />
                  {presets[kind].name}
                </button>
              ))}
            </div>
            <small>Move or resize after placing.</small>
            {failedAdd && <p role="alert">Could not place this object. Try again.</p>}
            <h2>Custom area</h2>
          </section>
        )}
        <AreaForm
          allowBedStyle
          defaultName={(kind) => nextName(kind, areas)}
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
  const growing = areas.filter((a) => a.kind === 'bed' || a.kind === 'pot');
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
  const resizeArea = (factor: number) => {
    if (!active) return;
    const { w, h } = dimensions(active);
    edit(active, resized(active, w * factor, h * factor), 'Object resized');
  };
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
                    const x = a.id === preview?.id ? preview.x : a.xCm,
                      y = a.id === preview?.id ? preview.y : a.yCm;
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
        )}
        <div className="yard-side">
          {active && (
            <div className="garden-form area-summary">
              <div className="bar">
                <select
                  aria-label="Selected area"
                  value={active.id}
                  onChange={(e) => {
                    setSelected(e.target.value);
                    if (!growing.some((a) => a.id === e.target.value)) setWholeYard(true);
                  }}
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
                  onClick={() => {
                    setEditing(!editing);
                    if (editing) setWholeYard(false);
                    else if (!growing.includes(active)) setWholeYard(true);
                  }}
                >
                  {editing ? <Check /> : <SlidersHorizontal />}
                </button>
              </div>
              <small>
                {active.sun === 'full' && <Sun size={15} aria-hidden="true" />}{' '}
                {describe(active, metric)}
                {editing ? ' · ' + active.rotationDeg + '°' : ''}
              </small>
              {selectedCrops.length > 0 && (
                <div className="yard-crops" aria-label="Plantings in selected area">
                  {[...new Set(selectedCrops.map((c) => c.name))].map((name) => {
                    const group = selectedCrops.filter((c) => c.name === name);
                    const count = group.reduce((n, c) => n + (c.ghost ? 0 : c.quantity), 0);
                    return (
                      <span key={name}>
                        <PlantArt plant={name + ' ' + group[0]?.botanical} size={25} />
                        {name} × {count || group.reduce((n, c) => n + c.quantity, 0)}
                        {!count ? ' · Out of season' : ''}
                      </span>
                    );
                  })}
                </div>
              )}
              {(selectedCrops.length > 0 ||
                (active.kind !== 'structure' && active.kind !== 'path')) && (
                <Link className="primary" to="/garden/area/$id" params={{ id: active.id }}>
                  {active.kind === 'bed' ? 'Open bed' : 'Open area'}
                  <ArrowRight />
                </Link>
              )}
              {editing && (
                <div className="layout-tools">
                  {hasPlans(active) && (
                    <small>
                      Clear plans in Garden Blocks before resizing or removing this area.
                    </small>
                  )}
                  {active.kind !== 'bed' && !hasPlans(active) && (
                    <div className="row">
                      <button
                        className="icon"
                        aria-label="Shrink object"
                        onClick={() => resizeArea(0.8)}
                      >
                        <Minus />
                      </button>
                      <button
                        className="icon"
                        aria-label="Enlarge object"
                        onClick={() => resizeArea(1.25)}
                      >
                        <Plus />
                      </button>
                      <small>Object size</small>
                    </div>
                  )}
                  <small>Drag to move or use the arrows.</small>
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
                      disabled={hasPlans(active)}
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
  const household = useHousehold();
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
        household?.userId ?? null,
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
