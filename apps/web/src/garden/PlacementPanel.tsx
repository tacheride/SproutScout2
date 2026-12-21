import { GrowingPlan } from './GrowingPlan.js';
import { newPlan, growingSteps, editStep } from './growing.js';
import { SunHint } from './SunHint.js';
import { useState } from 'react';
import { type Planting, type Area, type Garden, plantingMethodSchema } from '@sproutscout/shared';
import { type Point, type Placement, cmToInches, formatLength } from '@sproutscout/core';
import { Search, X } from 'lucide-react';
import { PlantArt } from '../PlantArt.js';
import { Arrows } from './AreaControls.js';
import { condition } from './useBed.js';
import type { Marker } from './scene.js';
import { planDates, suggestDates, type Schedule } from './dates.js';
import type { CatalogPlant } from '../catalog-client.js';

export interface Draft {
  series?: import('./Succession.js').Series | null;
  plant: CatalogPlant;
  point: Point;
  plan: Schedule;
  alternative?: Schedule;
  move?: Marker;
  fill?: { pattern: 'grid' | 'staggered'; region: Point[] } | null;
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
  block: string | undefined;
  draft: Draft;
  fillStats: { count: number; skipped: number; error: string };
  update: (next: Draft) => void;
  rotation: React.ReactNode;
  report: Placement;
  metric: boolean;
  date: string;
  garden: Garden;
  area: Area;
  choosePlant: () => void;
  showMap: () => void;
  cancel: () => void;
  place: (repeat: boolean) => Promise<void>;
  nudge: (x: number, y: number) => void;
}
export function PlacementPanel({
  block,
  draft,
  fillStats,
  rotation,
  update,
  report,
  metric,
  date,
  garden,
  area,
  choosePlant,
  showMap,
  cancel,
  place,
  nudge,
}: Props) {
  const [busy, setBusy] = useState(false);
  const { plant, point, plan } = draft;
  const dates = planDates(plan, plant);
  const fill = draft.fill;
  const blocked =
    (fill ? !fillStats.count : report.outOfBounds) ||
    (!draft.move && (!dates || !!(plan.growing && growingSteps(plan, plant, garden).error))) ||
    busy ||
    !plant.spacingCm;
  const state = condition(report);
  const spacing = metric
    ? Number(plant.spacingCm?.toFixed(1)) + ' cm'
    : Number(cmToInches(plant.spacingCm!).toFixed(1)) + ' in';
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
      <header className="editor-card-heading">
        <PlantArt plant={plant.slug} size={40} />
        <div>
          <h2>{plant.commonName}</h2>
          <small>
            {spacing} spacing{plan.growing && plan.start ? ' · ' + plan.start : ''}
          </small>
        </div>
        {!draft.move && !draft.copy && (
          <button className="icon" aria-label="Change plant" onClick={choosePlant}>
            <Search aria-hidden="true" />
          </button>
        )}
        <button className="icon" aria-label="Cancel placement" onClick={cancel}>
          <X aria-hidden="true" />
        </button>
      </header>

      {!draft.move && !plan.growing && (
        <>
          {!draft.alternative && (
            <button
              type="button"
              onClick={() =>
                update({ ...draft, alternative: plan, plan: newPlan(plant, garden, date) })
              }
            >
              Review growing plan
            </button>
          )}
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
                      garden.lastSpringFrost,
                    ),
                  })
                }
              >
                <option value="direct">Direct sow</option>
                <option value="transplant">Transplant</option>
                <option value="perennial_set">Perennial set</option>
              </select>
            </label>
          </div>
        </>
      )}
      <div role="status" className="placement-feedback" data-condition={state}>
        {fill ? (
          <strong>
            {fillStats.error || fillStats.count + ' available · ' + fillStats.skipped + ' blocked'}
          </strong>
        ) : (
          <>
            <strong>
              {block
                ? 'Reserved by Block ' + block + ' · Move this planting or change its dates.'
                : statusText[state]}
            </strong>
            {!!report.rotationWarnings.length && <small> · Rotation warning</small>}
          </>
        )}
      </div>
      {rotation}
      {!draft.move && !dates && (
        <small>
          {plan.growing
            ? 'Choose planting and harvest or removal dates in your growing plan.'
            : 'Check the plant date and harvest end in Placement options.'}
        </small>
      )}
      <div className="row editor-actions">
        {!draft.move && !draft.copy && !fill && plan.method !== 'perennial_set' && (
          <button onClick={() => update({ ...draft, series: null })}>Plan succession</button>
        )}
        <button className="primary" disabled={blocked} onClick={() => void submit(false)}>
          {fill
            ? 'Apply ' + fillStats.count + ' plants'
            : draft.move
              ? 'Save move'
              : report.valid
                ? 'Place here'
                : 'Place with warning'}
        </button>
      </div>
      {!draft.move && draft.alternative && (
        <button
          type="button"
          onClick={() => update({ ...draft, plan: draft.alternative!, alternative: plan })}
        >
          {plan.growing ? 'Use basic dates' : 'Review growing plan'}
        </button>
      )}
      {!draft.move && plan.growing && (
        <GrowingPlan
          plant={plant}
          garden={garden}
          plan={plan}
          onChange={(plan) => update({ ...draft, plan })}
        />
      )}
      <details className="editor-options">
        <summary>Placement options</summary>
        <div className="editor-options-content">
          <SunHint need={plant.sun} exposure={area.sun} />
          {!draft.move && !draft.copy && (
            <button
              aria-pressed={!!fill}
              onClick={() => {
                update({ ...draft, fill: fill ? null : { pattern: 'grid', region: [] } });
                showMap();
              }}
            >
              Fill region
            </button>
          )}
          {fill ? (
            <>
              <div className="row">
                {(['grid', 'staggered'] as const).map((pattern) => (
                  <button
                    key={pattern}
                    aria-pressed={pattern === fill.pattern}
                    onClick={() => update({ ...draft, fill: { ...fill, pattern } })}
                  >
                    {pattern === 'grid' ? 'Grid' : 'Staggered'}
                  </button>
                ))}
                <button onClick={() => update({ ...draft, fill: { ...fill, region: [] } })}>
                  Whole bed
                </button>
              </div>
              <p>
                Tap two corners for a rectangle or keep adding corners for a polygon. You can also
                nudge and add each corner.
              </p>
              <button
                onClick={() =>
                  update({ ...draft, fill: { ...fill, region: [...fill.region, point] } })
                }
              >
                Add corner
              </button>
              <p role="status">
                {fill.region.length ? fill.region.length + ' corners' : 'Whole bed'}
              </p>
            </>
          ) : (
            <>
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
              {report.missingData.includes('neighborDates') && (
                <p>Nearby dates missing. Assuming overlap.</p>
              )}
            </>
          )}
          <div className="row">
            <Arrows move={nudge} />
            <small>Step {metric ? '7.62 cm' : '3 in'}</small>
          </div>
          <small>{readout(point, metric)}</small>
          {!draft.move && (!plan.growing || plant.daysToMaturity || plan.growing.dates.harvest) && (
            <>
              <small>{plan.source}</small>
              <label>
                Harvest end
                <input
                  type="date"
                  value={plan.end}
                  onChange={(e) =>
                    update({
                      ...draft,
                      plan: plan.growing
                        ? editStep(plan, 'clear', e.target.value)
                        : { ...plan, end: e.target.value },
                    })
                  }
                />
              </label>
              {!dates ? (
                <p>
                  {!plant.daysToMaturity
                    ? 'Enter a plant date and harvest end. Add days to maturity in plant care to estimate harvest.'
                    : 'Choose a plant date and check the end date.'}
                </p>
              ) : (
                !plan.end &&
                !plan.growing && (
                  <small>
                    Estimated end {dates.end} from days to maturity. Enter your own end date to
                    change it.
                  </small>
                )
              )}
            </>
          )}
          {!draft.move && !fill && (
            <button disabled={blocked} onClick={() => void submit(true)}>
              Place another
            </button>
          )}
        </div>
      </details>
    </section>
  );
}
