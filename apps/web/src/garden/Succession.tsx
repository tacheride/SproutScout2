import { useState } from 'react';
import type { Round, RegionPattern } from '@sproutscout/core';
import { readout, type Draft } from './PlacementPanel.js';

export type Series = {
  firstStart: string;
  intervalDays: number;
  rounds: number;
  pattern: RegionPattern;
};
export function Succession({
  draft,
  area,
  metric,
  back,
  review,
  proposal,
  error,
  apply,
}: {
  draft: Draft;
  area: string;
  metric: boolean;
  back: () => void;
  review: (options: Series | null) => void;
  proposal: Round[];
  error: string;
  apply: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = proposal.filter((r) => r.point);
  const flags = new Set(
    proposal[0]?.flags.filter((f) => proposal.every((r) => r.flags.includes(f))),
  );
  return (
    <section className="garden-form placement-panel" aria-label="Succession planner">
      <h2>Succession planting</h2>
      <strong>
        {draft.plant.commonName} · {area}
      </strong>
      <small>
        {draft.plan.method === 'direct' ? 'Direct sow' : 'Transplant'} ·{' '}
        {draft.plant.daysToMaturity
          ? Math.round(draft.plant.daysToMaturity) + ' days to maturity'
          : 'Maturity unknown'}
      </small>
      <form
        className="series-form"
        hidden={!!proposal.length}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          review({
            firstStart: String(data.get('start')),
            intervalDays: Number(data.get('interval')),
            rounds: Number(data.get('rounds')),
            pattern: data.get('pattern') === 'grid' ? 'grid' : 'staggered',
          });
        }}
      >
        <label>
          First planting date
          <input name="start" type="date" required defaultValue={draft.plan.start} />
        </label>
        <div className="pair">
          <label>
            Interval (days)
            <input name="interval" type="number" min="1" required defaultValue="14" />
          </label>
          <label>
            Rounds (1–12)
            <input name="rounds" type="number" required min="1" max="12" defaultValue="6" />
          </label>
        </div>
        <label>
          Layout
          <select name="pattern">
            <option value="grid">Grid</option>
            <option value="staggered">Staggered</option>
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button type="button" onClick={back}>
            Back
          </button>
          <button className="primary">Preview rounds</button>
        </div>
      </form>
      {!!proposal.length && (
        <>
          {failed && <p role="alert">Could not save the series. Please try again.</p>}
          <h3>
            {ready.length} of {proposal.length} rounds fit
          </h3>
          <small>{[...flags].join(' · ')}</small>
          {new Set(ready.map((r) => r.point?.x + ',' + r.point?.y)).size < ready.length && (
            <small>× marks how many rounds share a spot at different times.</small>
          )}
          <ol className="series-list">
            {proposal.map((r) => (
              <li key={r.number}>
                <strong>{r.start}</strong> · {r.point ? readout(r.point, metric) : 'Skipped'}
                <small>
                  Harvest {r.harvest} – {r.end}
                </small>
                {r.reason && <strong>{r.reason}</strong>}
                {r.flags
                  .filter((f) => !flags.has(f))
                  .map((f) => (
                    <small key={f}>{f}</small>
                  ))}
              </li>
            ))}
          </ol>
          <div className="row">
            <button disabled={busy} onClick={() => review(null)}>
              Edit rounds
            </button>
            <button
              disabled={!ready.length || busy}
              className="primary"
              onClick={async () => {
                setBusy(true);
                try {
                  await apply();
                } catch {
                  setFailed(true);
                  setBusy(false);
                }
              }}
            >
              Apply {ready.length} {ready.length === 1 ? 'round' : 'rounds'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
