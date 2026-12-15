import { useState } from 'react';
import { type Planting, type Area, type Garden, plantingMethodSchema } from '@sproutscout/shared';
import { type Point, type Placement, cmToInches, formatLength } from '@sproutscout/core';
import { X } from 'lucide-react';
import { Arrows } from './Yard.js';
import { condition } from './useBed.js';
import { iconFor, type Marker } from './scene.js';
import { planDates, suggestDates, type Schedule } from './dates.js';
import type { CatalogPlant } from '../catalog-client.js';

export interface Draft {
  plant: CatalogPlant;
  point: Point;
  plan: Schedule;
  move?: Marker;
  copy?: Planting;
}
export const statusText = {
  Good: '✓ Good',
  Outside: '× Outside bed',
  Antagonist: '✕ Antagonist',
  Crowded: '⚠ Crowded',
  Unknown: '? Missing data',
};
export function readout(point: Point, metric: boolean) {
  const one = (v: number) => (metric ? +v.toFixed(1) + ' cm' : formatLength(v));
  return one(point.x) + ' across · ' + one(point.y) + ' down';
}
interface Props {
  draft: Draft;
  update: (next: Draft) => void;
  report: Placement;
  metric: boolean;
  date: string;
  garden: Garden;
  area: Area;
  cancel: () => void;
  place: (repeat: boolean) => Promise<void>;
  nudge: (x: number, y: number) => void;
}
export function PlacementPanel({
  draft,
  update,
  report,
  metric,
  date,
  garden,
  cancel,
  place,
  nudge,
}: Props) {
  const [busy, setBusy] = useState(false);
  const { plant, point, plan } = draft;
  const dates = planDates(plan, plant);
  const blocked = report.outOfBounds || (!draft.move && !dates) || busy || !plant.spacingCm;
  const state = condition(report);
  async function submit(repeat: boolean) {
    setBusy(true);
    try {
      await place(repeat);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="garden-form placement-panel" aria-label="Placement">
      <div className="bar">
        <h2>
          {iconFor(plant)} {plant.commonName}
        </h2>
        <button className="icon" aria-label="Cancel placement" onClick={cancel}>
          <X />
        </button>
      </div>
      <div role="status" className="placement-feedback">
        <strong>{statusText[state]}</strong>
        {report.antagonists.map((m) => (
          <p key={m.id}>
            {m.name} · {m.reason ?? 'Antagonist'}
          </p>
        ))}
        {!!report.spacingOverlaps.length && (
          <p>⚠ Spacing overlaps {report.spacingOverlaps.length} nearby.</p>
        )}
        {report.companions.map((m) => (
          <p key={m.id}>
            ✓ {m.name} · {m.reason ?? 'Companion'}
          </p>
        ))}
        {!!report.rotationWarnings.length && (
          <p>Rotation · Same family in this bed within three years.</p>
        )}
        {report.missingData.includes('neighborDates') && (
          <p>Nearby dates missing. Assuming overlap.</p>
        )}
      </div>
      <div className="bar">
        <Arrows move={nudge} />
        <small>Step {metric ? '7.62 cm' : '3 in'}</small>
      </div>
      <small>
        {readout(point, metric)} ·{' '}
        {metric
          ? Number(plant.spacingCm?.toFixed(1)) + ' cm'
          : Number(cmToInches(plant.spacingCm!).toFixed(1)) + ' in'}{' '}
        spacing
      </small>
      {!draft.move && (
        <>
          <label>
            Planting method
            <select
              value={plan.method}
              onChange={(e) =>
                update({
                  ...draft,
                  plan: suggestDates(
                    plant,
                    garden.hardinessZone,
                    date,
                    plantingMethodSchema.parse(e.target.value),
                  ),
                })
              }
            >
              <option value="direct">Direct sow</option>
              <option value="transplant">Transplant</option>
              <option value="perennial_set">Perennial set</option>
            </select>
          </label>
          <small>{plan.source}</small>
          <div className="pair">
            <label>
              Plant date
              <input
                type="date"
                value={plan.start}
                onChange={(e) => update({ ...draft, plan: { ...plan, start: e.target.value } })}
              />
            </label>
            <label>
              Harvest end
              <input
                type="date"
                value={plan.end}
                onChange={(e) => update({ ...draft, plan: { ...plan, end: e.target.value } })}
              />
            </label>
          </div>
          {!dates ? (
            <p>Choose a plant date and check the end date.</p>
          ) : (
            !plan.end && (
              <small>
                Estimated end {dates.end} from days to maturity. Enter your own end date to change
                it.
              </small>
            )
          )}
        </>
      )}
      <div className="row">
        <button className="primary" disabled={blocked} onClick={() => void submit(false)}>
          {draft.move ? 'Save move' : report.valid ? 'Place here' : 'Place with warning'}
        </button>
        {!draft.move && (
          <button disabled={blocked} onClick={() => void submit(true)}>
            Place another
          </button>
        )}
      </div>
    </section>
  );
}
