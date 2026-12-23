import { hasPlans, blockArt, memberships } from './blockGeometry.js';
import { plantKind } from '../PlantArt.js';
import { prepareCatalog, resolvePlants, type CatalogPlant } from '../catalog-client.js';
import { seasonState } from '@sproutscout/core';
import { useState, useEffect, useMemo } from 'react';
import { useHouseholdOverrides, useAreas, usePlantings } from '@sproutscout/local-db';

export function useYardCrops(
  rows: ReturnType<typeof useAreas>,
  plants: ReturnType<typeof usePlantings>,
  date: string,
) {
  const overrides = useHouseholdOverrides();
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
  useEffect(() => {
    void prepareCatalog()
      .then((snapshot) => setData(snapshot.plants))
      .catch(() => {
        /* The map remains usable without catalog artwork. */
      });
  }, []);
  return { catalog, crops };
}
