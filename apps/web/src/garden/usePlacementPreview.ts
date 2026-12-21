import { reservations, reserved } from './blockGeometry.js';
import { growingSteps, movePlan } from './growing.js';
import { bedFill, proposeSuccession } from '@sproutscout/core';
import { useMemo } from 'react';
import type { Garden, Area } from '@sproutscout/shared';
import { occupancy, checkPlacement, type Point } from '@sproutscout/core';
import { useBed, condition } from './useBed.js';
import { shapeOf } from './scene.js';
import { statusText, type Draft } from './PlacementPanel.js';
import { planDates } from './dates.js';

const emptyPreview: { point: Point; valid: boolean }[] = [];
const emptyRegion: Point[] = [];
export function usePlacementPreview(
  area: Area,
  garden: Garden,
  bed: Pick<ReturnType<typeof useBed>, 'neighbors' | 'relations' | 'rows'>,
  draft: Draft | null,
) {
  const shape = useMemo(() => shapeOf(area), [area]);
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
  return {
    proposal,
    error,
    planning,
    check,
    region,
    preview,
    available,
    fillStats,
    report,
    reticle,
  };
}
