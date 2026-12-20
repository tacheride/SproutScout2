import { lazy, Suspense } from 'react';
import { memberships, reservations, reserved } from './blockGeometry.js';
import { plantingDates } from './growingTasks.js';
import { growingSteps, newPlan, movePlan } from './growing.js';
import { useLocation } from '@tanstack/react-router';
import { Succession } from './Succession.js';
import { bedFill, proposeSuccession } from '@sproutscout/core';
import { Inspector } from './Inspector.js';
import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import type { Garden, Area, Planting } from '@sproutscout/shared';
import { newId, useSyncedRows } from '@sproutscout/local-db';
import { occupancy, checkPlacement, snapToGrid, type Point } from '@sproutscout/core';
import { ArrowLeft, Plus } from 'lucide-react';
import { PlantArt } from '../PlantArt.js';
import type { CatalogPlant } from '../catalog-client.js';
import { dimensions, describe } from './Yard.js';
import { Viewport } from './Viewport.js';
import { useBed, condition } from './useBed.js';
import { Canvas } from './Canvas.js';
import { defaultLayers, shapeOf } from './scene.js';
import { useGardenDate, setGardenDate } from './Timeline.js';
import { readout, PlacementPanel, statusText, type Draft } from './PlacementPanel.js';
import { Picker } from './Picker.js';
import { useSchedule } from './Schedule.js';
import { HistoryTools } from './history.js';
import { planDates, suggestDates } from './dates.js';
import './editor.css';

const GardenBlocks = lazy(() => import('./GardenBlocks.js'));
const emptyPreview: { point: Point; valid: boolean }[] = [];
const emptyRegion: Point[] = [];
type Props = { id: string; garden: Garden; metric: boolean };
export default function Designer(props: Props) {
  const areas = useSyncedRows('areas');
  const area = areas?.find(
    (a) => a.id === props.id && !a.deletedAt && a.gardenId === props.garden.id,
  );
  if (!areas) return <p role="status">Loading your area…</p>;
  if (!area)
    return (
      <section className="studio">
        <p>Area unavailable</p>
        <Link to="/garden">Back to yard</Link>
      </section>
    );
  return <Editor key={area.id} {...props} area={area} />;
}
function Editor({ area, garden, metric }: { area: Area; garden: Garden; metric: boolean }) {
  const date = useGardenDate(garden);
  const bed = useBed(area, date, garden);
  const navigate = useNavigate({ from: '/garden/area/$id' });
  // Keep the incoming draft while the router clears the placement query.
  const incoming = useLocation({ select: (l) => l.state.growingPlan });
  const [requestedPlan] = useState(incoming);
  const requestedPlant = useSearch({ from: '/garden/area/$id', select: (search) => search.plant });
  const [selected, select] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('planting'),
  );
  const { change, dialog } = useSchedule(garden, bed.lookup);
  const [picking, pick] = useState(false);
  const [draft, update] = useState<Draft | null>(null);
  const map = useRef<HTMLDivElement>(null);
  const { w, h } = dimensions(area);
  const shape = useMemo(() => shapeOf(area), [area]);
  const [blocks, setBlocks] = useState<{ year: number; index: number } | null>(null);
  const members = useMemo(() => memberships(area), [area]);
  const booked = useMemo(() => reservations(area, bed.rows ?? []), [area, bed.rows]);
  const series = draft?.series;
  const planning = series !== undefined;
  const { proposal, error } = useMemo(() => {
    if (!series || !draft) return { proposal: [], error: '' };
    const { plant } = draft;
    try {
      const proposal = proposeSuccession({
        ...series,
        area: shape,
        others: bed.neighbors,
        relations: bed.relations,
        lastSpringFrost: garden.lastSpringFrost,
        firstFallFrost: garden.firstFallFrost,
        plant: {
          ...plant,
          frostTolerant: typeof plant.frostTolerant === 'boolean' ? plant.frostTolerant : null,
          ...(draft.plan.growing
            ? { harvestWindowDays: 13 }
            : typeof plant.harvestWindowDays === 'number'
              ? { harvestWindowDays: plant.harvestWindowDays }
              : {}),
        },
      });
      if (
        proposal.some(
          (r) => r.point && reserved(area, booked, r.point, (plant.spacingCm ?? 0) / 2, r),
        )
      )
        return {
          proposal: [],
          error:
            'One or more rounds overlap a Garden Block. Choose different dates or a different bed.',
        };
      if (draft.plan.growing) {
        for (const round of proposal) {
          const plan = movePlan(draft.plan, plant, garden, round.start);
          const issue = growingSteps(plan, plant, garden).error;
          if (issue || plan.growing?.dates.harvest || plan.end)
            return {
              proposal: [],
              error: issue || 'Use suggested harvest and end dates for succession rounds.',
            };
        }
      }
      return { proposal, error: '' };
    } catch (e) {
      return { proposal: [], error: e instanceof Error ? e.message : 'Check planting dates.' };
    }
  }, [series, draft, shape, bed.neighbors, bed.relations, garden, area, booked]);
  const active = bed.markers.find((m) => m.row.id === selected);
  const member = selected ? members.get(selected) : undefined;
  const rotationYear = Number(date.slice(0, 4));
  const history = new Map<string, (typeof bed.markers)[number]>();
  const warnings = bed.markers.filter(
    (m) =>
      occupancy(m.row)?.start.startsWith(String(rotationYear)) &&
      bed.reports.get(m.row.id)?.rotationWarnings.length,
  );
  for (const marker of bed.markers) {
    const interval = occupancy(marker.row);
    if (
      !interval ||
      Number(interval.start.slice(0, 4)) >= rotationYear ||
      Number(interval.end.slice(0, 4)) < rotationYear - 3
    )
      continue;
    history.set(marker.row.plantId + interval.start.slice(0, 4), marker);
  }
  function rotation(ids: string[]) {
    if (!ids.length) return null;
    return (
      <div>
        <strong>
          Crop rotation · {bed.markers.find((m) => m.row.id === ids[0])?.plant.family}
        </strong>
        <p>Same family in this bed within three years. Consider another bed.</p>
        {ids.map((id) => {
          const prior = bed.markers.find((m) => m.row.id === id);
          if (!prior) return null;
          const start = occupancy(prior.row)?.start;
          return (
            <button
              key={id}
              onClick={() => {
                update(null);
                select(id);
                if (start) setGardenDate(start);
              }}
            >
              Inspect {prior.row.label || prior.plant.commonName} · {start}
            </button>
          );
        })}
      </div>
    );
  }
  const choose = useCallback(
    (plant: CatalogPlant) => {
      const zone = String(parseInt(garden.hardinessZone ?? '', 10));
      const calendar = plant.zoneCalendars?.[zone] as
        { directSow?: unknown; transplant?: unknown } | undefined;
      const method =
        plant.lifeCycle === 'perennial'
          ? 'perennial_set'
          : !calendar?.directSow &&
              (calendar?.transplant ||
                (typeof plant.sowIndoorWeeksBeforeFrost === 'number' &&
                  typeof plant.sowDirectDaysRelativeLastFrost !== 'number'))
            ? 'transplant'
            : 'direct';
      pick(false);
      select(null);
      update({
        plant,
        point: { x: w / 2, y: h / 2 },
        plan: (requestedPlant === plant.slug && requestedPlan) || newPlan(plant, garden, date),
        alternative: suggestDates(
          plant,
          garden.hardinessZone,
          date,
          method,
          garden.lastSpringFrost,
        ),
      });
    },
    [date, garden, h, w, requestedPlan, requestedPlant],
  );
  useEffect(() => {
    if (!requestedPlant || bed.loading || bed.failed) return;
    const plant = bed.plants.find((candidate) => candidate.slug === requestedPlant);
    if (plant?.spacingCm) choose(plant);
    else pick(true);
    void navigate({
      to: '/garden/area/$id',
      params: { id: area.id },
      replace: true,
      resetScroll: false,
      search: (search: { planting?: string }) =>
        search.planting ? { planting: search.planting } : {},
    });
  }, [requestedPlant, area.id, bed.loading, bed.failed, bed.plants, choose, navigate]);
  const [snapEnabled, snapToggle] = useState(true);
  const [dragging, drag] = useState(false);
  function startEdit(id: string, copy = false) {
    if (members.has(id)) return;
    const marker = bed.markers.find((m) => m.row.id === id);
    if (!marker) return;
    const { row, point, plant } = marker;
    const spacingCm = row.spacingCmOverride ?? plant.spacingCm;
    const range = occupancy(row);
    select(id);
    update({
      plant: { ...plant, spacingCm },
      point: copy
        ? { x: point.x, y: point.y + (point.y < h / 2 ? 1 : -1) * (spacingCm ?? 7.62) }
        : point,
      ...(copy ? { copy: row } : { move: marker }),
      plan: {
        start: range?.start ?? '',
        end: range?.end ?? '',
        method: row.method,
        source: 'Copied from this planting',
        ...(row.growing
          ? {
              growing: row.growing,
              season: range?.start.slice(0, 4) ?? date.slice(0, 4),
              end: row.growing.dates.clear ?? '',
            }
          : {}),
      },
    });
  }
  function saveMove(id: string, point: Point) {
    return change('Plant moved', [
      { table: 'plantings', id, patch: { xCm: point.x, yCm: point.y } },
    ]);
  }
  function cancelDrag() {
    drag(false);
    update(null);
  }
  function remove(id: string) {
    if (members.has(id)) return;
    void change('Plant removed', [
      { table: 'plantings', id, patch: { deletedAt: new Date().toISOString() } },
    ]);
    select(null);
  }
  const dates = draft?.move
    ? occupancy(draft.move.row)
    : draft
      ? planDates(draft.plan, draft.plant)
      : null;
  const others = bed.neighbors.filter((n) => n.id !== draft?.move?.row.id);
  const check = (point: Point) => {
    const block = reserved(area, booked, point, (draft!.plant.spacingCm ?? 0) / 2, dates);
    const result = checkPlacement({
      area: shape,
      plant: draft!.plant,
      positionCm: point,
      interval: dates,
      others,
      relations: bed.relations,
    });
    return block
      ? { ...result, valid: false, outOfBounds: true, block: 'ABCD'[block.index] }
      : { ...result, block: undefined };
  };
  const region = draft?.fill?.region ?? emptyRegion;
  const result = draft?.fill
    ? bedFill(shape, region, draft.plant.spacingCm ?? 0, draft.fill.pattern)
    : null;
  const preview = result?.ok
    ? result.value.map((point) => ({ point, valid: check(point).valid }))
    : emptyPreview;
  const available = preview.filter((p) => p.valid);
  const fillStats = {
    count: available.length,
    skipped: preview.length - available.length,
    error: result && !result.ok ? result.error : '',
  };
  const report = draft ? check(draft.point) : null;
  const reticle =
    draft && report && !draft.fill && !planning
      ? {
          point: draft.point,
          radius: (draft.plant.spacingCm ?? 0) / 2,
          valid: report.valid,
          label: statusText[condition(report)],
        }
      : null;
  function position(point: Point) {
    if (!snapEnabled) return point;
    const snap = snapToGrid(point, 7.62);
    return snap.ok ? snap.value : point;
  }
  function nudge(dx: number, dy: number) {
    if (draft)
      update({ ...draft, point: { x: draft.point.x + dx * 7.62, y: draft.point.y + dy * 7.62 } });
  }
  function tap(point: Point, id?: string) {
    if (planning) return;
    if (draft?.fill)
      update({
        ...draft,
        point: position(point),
        fill: { ...draft.fill, region: [...region, position(point)] },
      });
    else if (draft) update({ ...draft, point: position(point) });
    else select(id ?? null);
  }
  function createRow(
    d: Draft,
    point: Point,
    interval: NonNullable<ReturnType<typeof planDates>>,
  ): Partial<Planting> {
    const transplant = d.plan.method === 'transplant';
    return {
      areaId: area.id,
      plantId: d.plant.slug,
      label: d.copy?.label ?? null,
      method: d.plan.method,
      xCm: point.x,
      yCm: point.y,
      regionPointsCm: null,
      regionPattern: null,
      quantity: d.copy?.quantity ?? 1,
      spacingCmOverride: d.copy?.spacingCmOverride ?? null,
      sowIndoorDate: null,
      sowDate: transplant ? null : interval.start,
      transplantDate: transplant ? interval.start : null,
      harvestStart: null,
      harvestEnd: interval.end,
      removeDate: null,
      status: 'planned',
      successionGroupId: null,
      notes: d.copy?.notes ?? null,
      ...(d.plan.growing
        ? plantingDates({ ...d.plan, start: interval.start }, d.plant, garden)
        : {}),
    };
  }
  async function applySeries() {
    if (!draft) return;
    const group = newId();
    const edits = proposal.flatMap((round) =>
      round.point
        ? [
            {
              table: 'plantings' as const,
              id: newId(),
              patch: {
                ...createRow(
                  draft.plan.growing
                    ? { ...draft, plan: movePlan(draft.plan, draft.plant, garden, round.start) }
                    : draft,
                  round.point,
                  round,
                ),
                harvestStart: round.harvest,
                successionGroupId: group,
              },
            },
          ]
        : [],
    );
    if (!edits.length) return;
    await change('Planned ' + edits.length + ' rounds', edits);
    setGardenDate(proposal.find((r) => r.point)!.start);
    update(null);
    window.scrollTo(0, 0);
  }
  async function place(repeat: boolean) {
    if (planning) return;
    if (draft?.move && report && !report.outOfBounds) {
      await saveMove(draft.move.row.id, draft.point);
      update(null);
      return;
    }
    if (draft?.plan.growing && growingSteps(draft.plan, draft.plant, garden).error) return;
    const scheduled = draft && planDates(draft.plan, draft.plant);
    if (draft?.fill && scheduled) {
      if (!available.length) return;
      await change(
        'Filled ' + available.length + ' spots',
        available.map(({ point }) => ({
          table: 'plantings',
          id: newId(),
          patch: createRow(draft, point, scheduled),
        })),
      );
      setGardenDate(scheduled.start);
      update(null);
      window.scrollTo(0, 0);
      return;
    }
    if (!draft || !scheduled || !report || report.outOfBounds || !draft.plant.spacingCm) return;
    const id = newId();
    await change(draft.copy ? 'Plant copied' : 'Plant added', [
      { table: 'plantings', id, patch: createRow(draft, draft.point, scheduled) },
    ]);
    setGardenDate(scheduled.start);
    if (repeat) {
      const step = draft.plant.spacingCm;
      const next = { x: draft.point.x + step, y: draft.point.y };
      update({
        ...draft,
        point:
          next.x + step / 2 <= w
            ? next
            : {
                x: step / 2,
                y: draft.point.y + step / 2 + step <= h ? draft.point.y + step : step / 2,
              },
      });
    } else {
      select(id);
      update(null);
      window.scrollTo(0, 0);
    }
  }
  const [layers, toggle] = useState(defaultLayers);
  const [list, showList] = useState(false);
  const listPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (list) listPanel.current?.scrollIntoView({ block: 'nearest' });
  }, [list]);
  const placing = !!draft;
  useEffect(() => {
    if (placing && !dragging) map.current?.focus({ preventScroll: true });
  }, [placing, dragging]);
  function keyboard(e: React.KeyboardEvent) {
    const id = (e.target as Element).closest('[data-plant]')?.getAttribute('data-plant');
    if (!id && e.target !== map.current) return;
    if (planning) return;
    const direction: Record<string, [number, number]> = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const step = direction[e.key];
    if (step) {
      e.preventDefault();
      if (draft) nudge(...step);
      else if (id) {
        const m = bed.markers.find((m) => m.row.id === id);
        if (!m) return;
        startEdit(id);
        update(
          (old) =>
            old && {
              ...old,
              point: { x: m.point.x + step[0] * 7.62, y: m.point.y + step[1] * 7.62 },
            },
        );
      }
    } else if (e.key === 'Enter' && draft) {
      e.preventDefault();
      void place(false);
    } else if (e.key === 'Delete' && id && !draft) remove(id);
    else if (e.key === 'Escape') {
      update(null);
      select(null);
    }
  }
  if (bed.failed)
    return (
      <section className="studio">
        <p role="alert">Could not open the plant library.</p>
        <button onClick={bed.retry}>Retry</button>
      </section>
    );
  if (bed.loading) return <p role="status">Loading your bed…</p>;
  if (blocks)
    return (
      <Suspense fallback={<p role="status">Opening Garden Blocks…</p>}>
        <GardenBlocks
          area={area}
          garden={garden}
          year={blocks.year}
          initialIndex={blocks.index}
          rows={bed.rows ?? []}
          plants={bed.lookup}
          metric={metric}
          close={() => {
            setBlocks(null);
            select(null);
          }}
        />
      </Suspense>
    );
  return (
    <section className="studio designer" data-garden-date={date} data-placing={placing}>
      {dialog}
      {bed.scheduleError && (
        <p role="alert">Could not refresh missing tasks. Reopen this area to retry.</p>
      )}
      <div className="bed-heading">
        <Link to="/garden" className="icon" aria-label="Back to yard">
          <ArrowLeft aria-hidden="true" />
        </Link>
        <div>
          <h1>{area.name}</h1>
          <small>{describe(area, metric)}</small>
        </div>
        {active && !draft && (
          <button className="primary" onClick={() => pick(true)}>
            <Plus aria-hidden="true" /> Plant
          </button>
        )}
      </div>
      <div className="workspace">
        <div
          className="map-panel"
          ref={map}
          role="group"
          aria-label="Planting map. Use arrows to move and Enter to confirm."
          tabIndex={0}
          onKeyDown={keyboard}
        >
          <Viewport
            w={w}
            h={h}
            onTap={tap}
            {...(!draft || dragging
              ? {
                  onPickup: (id: string) => {
                    if (members.has(id)) {
                      select(id);
                      return;
                    }
                    drag(true);
                    startEdit(id);
                  },
                  onCancelDrag: cancelDrag,
                  onDragPlant: (id: string, raw: Point, commit: boolean) => {
                    const point = position(raw);
                    if (commit) {
                      if (draft?.move && !check(point).outOfBounds) void saveMove(id, point);
                      cancelDrag();
                    } else update((old) => old && { ...old, point });
                  },
                }
              : {})}
          >
            {(scale) => (
              <Canvas
                area={area}
                markers={bed.markers}
                layers={layers}
                metric={metric}
                scale={scale}
                selected={selected}
                reticle={reticle}
                preview={
                  planning
                    ? proposal.flatMap((r) =>
                        r.point ? [{ point: r.point, valid: true, round: r.number }] : [],
                      )
                    : preview
                }
                region={region}
                onSelect={draft ? () => {} : select}
              />
            )}
          </Viewport>
          {dragging && reticle && (
            <output className="drag-readout">
              {reticle.label} · {readout(reticle.point, metric)}
            </output>
          )}
          <small className="bed-map-caption">
            {planning
              ? 'Succession preview'
              : draft
                ? draft.fill
                  ? 'Tap soil to add corners'
                  : 'Tap soil to move the target'
                : 'Select a plant on the map to inspect it.'}
          </small>
        </div>
        <div className="bed-map-tools">
          <div className="bar bed-tools">
            <button aria-pressed={snapEnabled} onClick={() => snapToggle(!snapEnabled)}>
              Snap {snapEnabled ? 'on' : 'off'}
            </button>
            <small>
              {bed.markers.length} {bed.markers.length === 1 ? 'planting' : 'plantings'}
            </small>
            <HistoryTools />
          </div>
          <div className="row">
            <button aria-pressed={list} onClick={() => showList(!list)}>
              Planting list
            </button>
            <details>
              <summary>Layers</summary>
              <div className="row">
                {(Object.keys(layers) as (keyof typeof layers)[]).map((k) => (
                  <button
                    key={k}
                    aria-pressed={layers[k]}
                    onClick={() => toggle({ ...layers, [k]: !layers[k] })}
                  >
                    {
                      {
                        sun: 'Sun',
                        labels: 'Labels',
                        companions: 'Companions',
                        spacing: 'Spacing circles',
                        ghost: 'Out of season',
                      }[k]
                    }
                  </button>
                ))}
              </div>
            </details>
          </div>
          {list && (
            <section aria-label="Plantings" className="planting-list" ref={listPanel}>
              {!bed.markers.length && <p>No plantings yet.</p>}
              {bed.markers.map((m) => (
                <button
                  key={m.row.id}
                  onClick={() => {
                    update(null);
                    select(m.row.id);
                  }}
                >
                  {members.has(m.row.id) ? m.row.label : m.plant.commonName} ·{' '}
                  {readout(m.point, metric)} · {statusText[m.conflict]}
                  {bed.reports.get(m.row.id)?.rotationWarnings.length ? ' · Rotation warning' : ''}
                  {m.hints.map((h) => (
                    <small key={h}>? {h}</small>
                  ))}
                  {m.ghost ? ' · Out of season' : ''}
                </button>
              ))}
            </section>
          )}
        </div>
        <div className="bed-details">
          {draft && planning ? (
            <Succession
              draft={draft}
              area={area.name}
              metric={metric}
              proposal={proposal}
              error={error}
              apply={applySeries}
              review={(options) => {
                update({ ...draft, series: options });
                if (options) map.current?.scrollIntoView({ block: 'nearest' });
              }}
              back={() => {
                const next = { ...draft };
                delete next.series;
                update(next);
              }}
            />
          ) : draft && report ? (
            <PlacementPanel
              block={report.block}
              rotation={rotation(report.rotationWarnings)}
              {...{ draft, update, report, fillStats, metric, date, garden, area, nudge, place }}
              choosePlant={() => pick(true)}
              showMap={() => map.current?.scrollIntoView({ block: 'nearest' })}
              cancel={() => update(null)}
            />
          ) : active && member ? (
            <section className="garden-form">
              <h2>{active.row.label}</h2>
              <p>
                {active.row.quantity} plants · {member.year}
              </p>
              <button className="primary" onClick={() => setBlocks(member)}>
                Open Garden Blocks
              </button>
              <button onClick={() => select(null)}>Close</button>
            </section>
          ) : active ? (
            <Inspector
              garden={garden}
              rotation={rotation(bed.reports.get(active.row.id)!.rotationWarnings)}
              exposure={area.sun}
              key={active.row.id}
              marker={active}
              feedback={bed.reports.get(active.row.id)!}
              metric={metric}
              onMove={() => startEdit(active.row.id)}
              onCopy={() => startEdit(active.row.id, true)}
              onRemove={() => remove(active.row.id)}
              onClose={() => select(null)}
              patch={(patch) =>
                change('Planting edited', [{ table: 'plantings', id: active.row.id, patch }])
              }
            />
          ) : (
            <>
              <button className="primary bed-choose" onClick={() => pick(true)}>
                <Plus aria-hidden="true" /> Choose a plant
              </button>
              {(area.kind === 'bed' || area.kind === 'pot') && (
                <button
                  onClick={() => {
                    setBlocks({ year: rotationYear, index: 0 });
                    window.scrollTo(0, 0);
                  }}
                >
                  Garden Blocks
                </button>
              )}
              {area.kind === 'bed' && (
                <details className="editor-options rotation-history">
                  <summary>
                    Crop rotation ·{' '}
                    {warnings.length
                      ? warnings.length + (warnings.length === 1 ? ' warning' : ' warnings')
                      : '3-year history'}
                  </summary>
                  <p>
                    For {rotationYear}, check families grown here in {rotationYear - 3}–
                    {rotationYear - 1}. Missing dates or families can leave gaps in this check.
                  </p>
                  {warnings.map((m) => (
                    <button key={m.row.id} onClick={() => select(m.row.id)}>
                      ⚠ {m.row.label || m.plant.commonName} · {m.plant.family}
                    </button>
                  ))}
                  {!history.size && <small>No dated plantings in those years.</small>}
                  {Array.from(history.values(), (m) => (
                    <button
                      key={m.row.id}
                      onClick={() => {
                        select(m.row.id);
                        setGardenDate(occupancy(m.row)!.start);
                      }}
                    >
                      {occupancy(m.row)!.start.slice(0, 4)} · {m.row.label || m.plant.commonName} ·{' '}
                      {m.plant.family || 'Unknown family'}
                    </button>
                  ))}
                </details>
              )}
              <section className="bed-growing">
                <h2>Growing here</h2>
                {!bed.markers.length && <p className="muted">No plantings yet.</p>}
                {bed.markers.slice(0, 4).map(({ row, plant, point }) => (
                  <button key={row.id} onClick={() => select(row.id)}>
                    <PlantArt plant={plant.slug} size={32} />
                    {row.label || plant.commonName} · {readout(point, metric)}
                  </button>
                ))}
                {bed.markers.length > 4 && (
                  <button onClick={() => showList(true)}>
                    View all {bed.markers.length} plantings
                  </button>
                )}
              </section>
            </>
          )}
        </div>
        {picking && (
          <Picker
            plants={bed.plants}
            metric={metric}
            onChoose={choose}
            onClose={() => pick(false)}
          />
        )}
      </div>
    </section>
  );
}
