import { Inspector } from './Inspector.js';
import { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import type { Garden, Area, Planting } from '@sproutscout/shared';
import { newId, useSyncedRows } from '@sproutscout/local-db';
import { occupancy, checkPlacement, snapToGrid, type Point } from '@sproutscout/core';
import { Plus } from 'lucide-react';
import type { CatalogPlant } from '../catalog-client.js';
import { dimensions, describe } from './Yard.js';
import { Viewport } from './Viewport.js';
import { useBed, condition } from './useBed.js';
import { Canvas } from './Canvas.js';
import { defaultLayers, shapeOf } from './scene.js';
import { useGardenDate, setGardenDate } from './Timeline.js';
import { readout, PlacementPanel, statusText, type Draft } from './PlacementPanel.js';
import { Picker } from './Picker.js';
import { change, HistoryTools } from './history.js';
import { planDates, suggestDates } from './dates.js';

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
  return <Editor {...props} area={area} />;
}
function Editor({ area, garden, metric }: { area: Area; garden: Garden; metric: boolean }) {
  const date = useGardenDate(garden);
  const bed = useBed(area, date);
  const [selected, select] = useState<string | null>(null);
  const [picking, pick] = useState(false);
  const [draft, update] = useState<Draft | null>(null);
  const { w, h } = dimensions(area);
  const shape = useMemo(() => shapeOf(area), [area]);
  const active = bed.markers.find((m) => m.row.id === selected);
  function choose(plant: CatalogPlant) {
    const zone = String(parseInt(garden.hardinessZone ?? '', 10));
    const calendar = plant.zoneCalendars?.[zone] as
      { directSow?: unknown; transplant?: unknown } | undefined;
    const method =
      plant.lifeCycle === 'perennial'
        ? 'perennial_set'
        : !calendar?.directSow && calendar?.transplant
          ? 'transplant'
          : 'direct';
    pick(false);
    select(null);
    update({
      plant,
      point: { x: w / 2, y: h / 2 },
      plan: suggestDates(plant, garden.hardinessZone, date, method),
    });
  }
  const [snapEnabled, snapToggle] = useState(true);
  const [dragging, drag] = useState(false);
  function startEdit(id: string, copy = false) {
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
  const check = (point: Point) =>
    checkPlacement({
      area: shape,
      plant: draft!.plant,
      positionCm: point,
      interval: dates,
      others,
      relations: bed.relations,
    });
  const report = draft ? check(draft.point) : null;
  const reticle =
    draft && report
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
    if (draft) update({ ...draft, point: position(point) });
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
    };
  }
  async function place(repeat: boolean) {
    if (draft?.move && report && !report.outOfBounds) {
      await saveMove(draft.move.row.id, draft.point);
      update(null);
      return;
    }
    const scheduled = draft && planDates(draft.plan, draft.plant);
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
  if (bed.failed)
    return (
      <section className="studio">
        <p role="alert">Could not open the plant library.</p>
        <button onClick={bed.retry}>Retry</button>
      </section>
    );
  if (bed.loading) return <p role="status">Loading your bed…</p>;
  return (
    <section className="studio designer" data-garden-date={date}>
      <div className="bar bed-heading">
        <Link to="/garden">← Yard</Link>
        <div>
          <h1>{area.name}</h1>
          <small>{describe(area, metric)}</small>
        </div>
        <button className="primary" onClick={() => pick(true)}>
          <Plus />
          Plant
        </button>
      </div>
      <div className="workspace">
        <div className="map-panel">
          <Viewport
            w={w}
            h={h}
            onTap={tap}
            {...(!draft || dragging
              ? {
                  onPickup: (id: string) => {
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
                layers={defaultLayers}
                metric={metric}
                scale={scale}
                selected={selected}
                reticle={reticle}
                preview={emptyPreview}
                region={emptyRegion}
                onSelect={select}
              />
            )}
          </Viewport>
          {dragging && reticle && (
            <output className="drag-readout">
              {reticle.label} · {readout(reticle.point, metric)}
            </output>
          )}
          <div className="bar bed-tools">
            <button aria-pressed={snapEnabled} onClick={() => snapToggle(!snapEnabled)}>
              Snap {snapEnabled ? 'on' : 'off'}
            </button>
            <small>
              {draft ? 'Tap soil to move the target' : bed.markers.length + ' plantings'}
            </small>
            <HistoryTools />
          </div>
        </div>
        <div className="bed-details">
          {draft && report ? (
            <PlacementPanel
              {...{ draft, update, report, metric, date, garden, area, nudge, place }}
              cancel={() => update(null)}
            />
          ) : active ? (
            <Inspector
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
            <p className="muted">
              {bed.markers.length
                ? 'Select a planting to inspect it.'
                : 'Choose + Plant to start filling your bed.'}
            </p>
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
