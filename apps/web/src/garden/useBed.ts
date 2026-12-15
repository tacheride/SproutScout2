import { useState, useMemo, useEffect } from 'react';
import { useHouseholdOverrides, useSyncedRows } from '@sproutscout/local-db';
import { seasonState } from '@sproutscout/core';
import { prepareCatalog, resolvePlants } from '../catalog-client.js';
import type { Marker } from './scene.js';

export function useBed(id: string, date: string) {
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
  const rows = useSyncedRows('plantings');
  const overrides = useHouseholdOverrides();
  const plants = useMemo(
    () => resolvePlants(catalog?.plants ?? [], overrides),
    [catalog, overrides],
  );
  const lookup = useMemo(() => new Map(plants.map((p) => [p.slug, p])), [plants]);
  const markers = useMemo(() => {
    const result: Marker[] = [];
    for (const row of rows ?? []) {
      if (row.deletedAt || row.areaId !== id || row.xCm === null || row.yCm === null) continue;
      const plant = lookup.get(row.plantId);
      if (!plant) continue;
      const spacing = row.spacingCmOverride ?? plant.spacingCm;
      result.push({
        row,
        plant,
        point: { x: row.xCm, y: row.yCm },
        radius: (spacing ?? 0) / 2,
        ...seasonState(row, plant.lifeCycle === 'perennial', date),
        conflict: spacing ? 'Good' : 'Unknown',
        friend: false,
      });
    }
    return result;
  }, [rows, lookup, id, date]);
  return {
    markers,
    plants,
    catalog,
    loading: !rows || !catalog || !overrides,
    failed,
    retry: () => retry((v) => v + 1),
  };
}
