import { useGardenDate } from './Timeline.js';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { Garden } from '@sproutscout/shared';
import { useSyncedRows } from '@sproutscout/local-db';
import { dimensions, describe } from './Yard.js';
import { Viewport } from './Viewport.js';
import { useBed } from './useBed.js';
import { Canvas } from './Canvas.js';
import { defaultLayers } from './scene.js';
import type { Point } from '@sproutscout/core';

const emptyPreview: { point: Point; valid: boolean }[] = [];
const emptyRegion: Point[] = [];

export default function Designer({
  id,
  garden,
  metric,
}: {
  id: string;
  garden: Garden;
  metric: boolean;
}) {
  const areas = useSyncedRows('areas');
  const area = areas?.find((a) => a.id === id && !a.deletedAt && a.gardenId === garden.id);
  const date = useGardenDate(garden);
  const bed = useBed(id, date);
  const [selected, select] = useState<string | null>(null);
  if (bed.failed)
    return (
      <section className="studio">
        <p role="alert">Could not open the plant library.</p>
        <button onClick={bed.retry}>Retry</button>
      </section>
    );
  if (!areas || bed.loading) return <p role="status">Loading your bed…</p>;
  if (!area)
    return (
      <section className="studio">
        <p>Area unavailable</p>
        <Link to="/garden">Back to yard</Link>
      </section>
    );
  const { w, h } = dimensions(area);
  return (
    <section className="studio designer" data-garden-date={date}>
      <div className="bar">
        <Link to="/garden">← Yard</Link>
        <div>
          <h1>{area.name}</h1>
          <small>{describe(area, metric)}</small>
        </div>
      </div>
      <Viewport w={w} h={h} onTap={(_, id) => select(id ?? null)}>
        {(scale) => (
          <Canvas
            area={area}
            markers={bed.markers}
            layers={defaultLayers}
            metric={metric}
            scale={scale}
            selected={selected}
            reticle={null}
            preview={emptyPreview}
            region={emptyRegion}
            onSelect={select}
          />
        )}
      </Viewport>
    </section>
  );
}
