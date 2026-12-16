import { useState } from 'react';
import type { Round, RegionPattern } from '@sproutscout/core';
import { PlantArt } from '../PlantArt.js';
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
      <header className="editor-card-heading">
        <PlantArt plant={draft.plant.slug} size={40} />
        <div>
          <h2>Succession planting</h2>
          <small>
            {draft.plant.commonName} · {area}
          </small>
        </div>
      </header>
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
        <div className="pair">
          <label>
            First planting date
            <input name="start" type="date" required defaultValue={draft.plan.start} />
          </label>
          <label>
            Layout
            <select name="pattern">
              <option value="grid">Grid</option>
              <option value="staggered">Staggered</option>
            </select>
          </label>
        </div>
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
        {error && <p role="alert">{error}</p>}
        <div className="row editor-actions">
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
          <div className="row editor-actions">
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
          {flags.size > 0 && <small>{[...flags].join(' · ')}</small>}
          {new Set(ready.map((r) => r.point?.x + ',' + r.point?.y)).size < ready.length && (
            <small>× marks how many rounds share a spot at different times.</small>
          )}
          <ol className="series-list" aria-label="Round dates">
            {proposal.map((r) => (
              <li key={r.number}>
                <strong>Round {r.number}</strong>
                <small>
                  Plant {r.start} · Harvest {r.harvest} – {r.end}
                </small>
                <small>{r.point ? readout(r.point, metric) : 'Skipped'}</small>
                {r.reason && <strong>{r.reason}</strong>}
                {r.flags
                  .filter((f) => !flags.has(f))
                  .map((f) => (
                    <small key={f}>{f}</small>
                  ))}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
