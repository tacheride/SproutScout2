import { plantingDates } from './growingTasks.js';
import { growingSteps, movePlan } from './growing.js';
import { useState } from 'react';
import type { Garden, Area, Planting } from '@sproutscout/shared';
import { newId } from '@sproutscout/local-db';
import { snapToGrid, type Point } from '@sproutscout/core';
import { dimensions } from './landscape.js';
import type { useBed } from './useBed.js';
import { setGardenDate } from './Timeline.js';
import { type Draft } from './PlacementPanel.js';
import type { useSchedule } from './Schedule.js';
import { planDates } from './dates.js';
import { usePlacementPreview } from './usePlacementPreview.js';

export function usePlacement({
  area,
  garden,
  bed,
  change,
  select,
}: {
  area: Area;
  garden: Garden;
  bed: ReturnType<typeof useBed>;
  change: ReturnType<typeof useSchedule>['change'];
  select: (id: string | null) => void;
}) {
  const [draft, update] = useState<Draft | null>(null);
  const { w, h } = dimensions(area);
  const [snapEnabled, snapToggle] = useState(true);
  const [dragging, drag] = useState(false);
  function saveMove(id: string, point: Point) {
    return change('Plant moved', [
      { table: 'plantings', id, patch: { xCm: point.x, yCm: point.y } },
    ]);
  }
  function cancelDrag() {
    drag(false);
    update(null);
  }
  const feedback = usePlacementPreview(area, garden, bed, draft);
  const { proposal, planning, check, region, available, report } = feedback;
  function dragPlant(id: string, raw: Point, commit: boolean) {
    const point = position(raw);
    if (commit) {
      if (draft?.move && !check(point).outOfBounds) void saveMove(id, point);
      cancelDrag();
    } else update((old) => old && { ...old, point });
  }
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
  return {
    draft,
    update,
    snapEnabled,
    snapToggle,
    dragging,
    drag,
    dragPlant,
    cancelDrag,
    feedback,
    nudge,
    tap,
    applySeries,
    place,
  };
}
