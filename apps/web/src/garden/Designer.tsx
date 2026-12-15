import { Link } from '@tanstack/react-router';
import type { Garden } from '@sproutscout/shared';
import { useSyncedRow } from '@sproutscout/local-db';
import { dimensions, describe } from './Yard.js';
import { Viewport } from './Viewport.js';

export default function Designer({
  id,
  garden,
  metric,
}: {
  id: string;
  garden: Garden;
  metric: boolean;
}) {
  const area = useSyncedRow('areas', id);
  if (!area || area.deletedAt || area.gardenId !== garden.id)
    return (
      <section className="studio">
        <p>Area unavailable</p>
        <Link to="/garden">Back to yard</Link>
      </section>
    );
  const { w, h } = dimensions(area);
  return (
    <section className="studio designer">
      <div className="bar">
        <Link to="/garden">← Yard</Link>
        <div>
          <h1>{area.name}</h1>
          <small>{describe(area, metric)}</small>
        </div>
      </div>
      <Viewport w={w} h={h}>
        {() => <rect width={w} height={h} fill="#513623" stroke="#bc8753" strokeWidth={4} />}
      </Viewport>
    </section>
  );
}
