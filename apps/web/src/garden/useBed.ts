import { scheduleFor, addMissingTasks } from './scheduleBatch.js';
import {
  checkPlacement,
  indexRelations,
  occupancy,
  type Neighbor,
  type Placement,
} from '@sproutscout/core';
import type { Area, Garden } from '@sproutscout/shared';
import { shapeOf } from './scene.js';
import { useState, useMemo, useEffect } from 'react';
import { useHouseholdOverrides, usePlantings } from '@sproutscout/local-db';
import { seasonState } from '@sproutscout/core';
import { prepareCatalog, resolvePlants } from '../catalog-client.js';
import type { Marker } from './scene.js';

export function useBed(area: Area | undefined, date: string, garden?: Garden) {
  const [catalog, setCatalog] = useState<Awaited<ReturnType<typeof prepareCatalog>>>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void prepareCatalog()
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const rows = usePlantings(garden?.id, area?.id);
  const overrides = useHouseholdOverrides();
  const plants = useMemo(
    () => resolvePlants(catalog?.plants ?? [], overrides),
    [catalog, overrides],
  );
  const lookup = useMemo(() => new Map(plants.map((p) => [p.slug, p])), [plants]);
  const [scheduleError, reportError] = useState(false);
  useEffect(() => {
    if (!garden || !catalog || !overrides || (area && !overrides.length)) return;
    reportError(false);
    void addMissingTasks(garden, lookup, area?.id).catch(() => reportError(true));
  }, [garden, catalog, lookup, area, overrides]);
  const relations = useMemo(() => indexRelations(catalog?.relations ?? []), [catalog]);
  const data = useMemo(() => {
    const neighbors: Neighbor[] = [];
    const reports = new Map<string, Placement>();
    const entries: Marker[] = [];
    if (area) {
      for (const row of rows ?? []) {
        if (row.deletedAt || row.areaId !== area.id || row.xCm === null || row.yCm === null)
          continue;
        const plant = lookup.get(row.plantId);
        if (!plant) continue;
        const spacing = row.spacingCmOverride ?? plant.spacingCm;
        const point = { x: row.xCm, y: row.yCm };
        neighbors.push({
          id: row.id,
          plant: { ...plant, spacingCm: spacing },
          point,
          interval: occupancy(row),
        });
        entries.push({
          row,
          plant,
          point,
          radius: (spacing ?? 0) / 2,
          ghost: false,
          dormant: false,
          conflict: 'Unknown',
          friend: false,
          hints: garden
            ? scheduleFor(garden, plant, row, []).missingData.map((h) => h.message)
            : [],
        });
      }
      for (const [i, candidate] of neighbors.entries()) {
        const marker = entries[i]!;
        const report = checkPlacement({
          area: shapeOf(area),
          plant: candidate.plant,
          positionCm: candidate.point,
          interval: candidate.interval,
          others: neighbors.filter((other) => other !== candidate),
          relations,
        });
        marker.conflict = condition(report);
        marker.friend = !!report.companions.length;
        reports.set(candidate.id, report);
      }
    }
    return { neighbors, reports, entries };
  }, [area, rows, lookup, relations, garden]);
  const markers = useMemo(
    () =>
      data.entries.map((marker) => ({
        ...marker,
        ...seasonState(marker.row, marker.plant.lifeCycle === 'perennial', date),
      })),
    [data, date],
  );

  return {
    scheduleError,
    rows,
    lookup,
    markers,
    relations,
    ...data,
    plants,
    catalog,
    loading: !rows || !catalog || !overrides,
    failed,
    retry: () => retry((v) => v + 1),
  };
}

export function condition(report: Placement): Marker['conflict'] {
  if (report.outOfBounds) return 'Outside';
  if (report.antagonists.length) return 'Antagonist';
  if (report.spacingOverlaps.length) return 'Crowded';
  if (report.missingData.length) return 'Unknown';
  return 'Good';
}
