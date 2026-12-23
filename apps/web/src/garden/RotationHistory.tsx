import { occupancy } from '@sproutscout/core';
import type { useBed } from './useBed.js';
import { setGardenDate } from './Timeline.js';

type RotationBed = Pick<ReturnType<typeof useBed>, 'markers' | 'reports'>;
export function RotationHistory({
  bed,
  rotationYear,
  select,
}: {
  bed: RotationBed;
  rotationYear: number;
  select: (id: string) => void;
}) {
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
  return (
    <details className="editor-options rotation-history">
      <summary>
        Crop rotation ·{' '}
        {warnings.length
          ? warnings.length + (warnings.length === 1 ? ' warning' : ' warnings')
          : '3-year history'}
      </summary>
      <p>
        For {rotationYear}, check families grown here in {rotationYear - 3}–{rotationYear - 1}.
        Missing dates or families can leave gaps in this check.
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
  );
}
export function RotationWarning({
  bed,
  ids,
  onInspect,
}: {
  bed: RotationBed;
  ids: string[];
  onInspect: (id: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <div>
      <strong>Crop rotation · {bed.markers.find((m) => m.row.id === ids[0])?.plant.family}</strong>
      <p>Same family in this bed within three years. Consider another bed.</p>
      {ids.map((id) => {
        const prior = bed.markers.find((m) => m.row.id === id);
        if (!prior) return null;
        const start = occupancy(prior.row)?.start;
        return (
          <button
            key={id}
            onClick={() => {
              onInspect(id);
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
