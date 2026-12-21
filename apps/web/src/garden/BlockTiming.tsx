import { type CSSProperties } from 'react';
import { Leaf, Sprout, Sun } from 'lucide-react';
import { PlantArt } from '../PlantArt.js';
import type { PreviewRound } from './blockTypes.js';

export const seasons = [
  { label: 'Spring', icon: Sprout, key: 'spring' },
  { label: 'Summer', icon: Sun, key: 'summer' },
  { label: 'Fall', icon: Leaf, key: 'fall' },
] as const;
const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
export function dateLabel(date: string) {
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? date : shortDate.format(value);
}

function indoorDate(round: PreviewRound) {
  return round.plan.method === 'transplant'
    ? round.tasks.find((task) => /start seeds|sow.*indoor/i.test(task.title))?.date
    : undefined;
}

export function PlanTiming({ rounds }: { rounds: PreviewRound[] }) {
  if (!rounds.length) return null;
  const dates = rounds
    .flatMap((round) => [indoorDate(round), round.plan.start, round.end])
    .filter((date): date is string => !!date && Number.isFinite(Date.parse(date)))
    .sort();
  const firstMonth = new Date((dates[0] ?? '').slice(0, 7) + '-01');
  const endMonth = new Date((dates.at(-1) ?? '').slice(0, 7) + '-01');
  endMonth.setUTCMonth(endMonth.getUTCMonth() + 1);
  const monthCount =
    (endMonth.getUTCFullYear() - firstMonth.getUTCFullYear()) * 12 +
    endMonth.getUTCMonth() -
    firstMonth.getUTCMonth();
  const interval = Math.max(1, Math.ceil(monthCount / 6));
  const offset = (date: string | Date) =>
    ((new Date(date).getTime() - firstMonth.getTime()) * 100) /
    Math.max(1, endMonth.getTime() - firstMonth.getTime());
  const bar = (from: string, to: string): CSSProperties => ({
    left: offset(from) + '%',
    width: Math.max(0.6, offset(to) - offset(from)) + '%',
  });
  const ticks = Array.from(
    { length: dates.length ? Math.ceil(monthCount / interval) : 0 },
    (_, index) => {
      const month = new Date(firstMonth);
      month.setUTCMonth(month.getUTCMonth() + index * interval);
      const next = new Date(month);
      next.setUTCMonth(next.getUTCMonth() + 1);
      return { month: monthLabel.format(month), left: (offset(month) + offset(next)) / 2 + '%' };
    },
  );
  return (
    <>
      <div className="block-box">
        {!!ticks.length && (
          <div className="block-axis" aria-hidden="true">
            {ticks.map(({ month, left }) => (
              <span key={left} style={{ left }}>
                {month}
              </span>
            ))}
          </div>
        )}
        {rounds.map((round, index) => {
          const indoor = indoorDate(round);
          return (
            <div className="block-timing" key={round.plan.start + round.plant.slug + index}>
              <span className="block-art">
                <PlantArt plant={round.plant.commonName} />
              </span>
              <div>
                <div className="block-row">
                  <b>{round.plant.commonName}</b>
                  <small>
                    {[round.plan.start, round.end].filter(Boolean).map(dateLabel).join(' – ') ||
                      'Dates unavailable'}
                  </small>
                </div>
                {round.plan.start && round.end && (
                  <div className="block-track" aria-hidden="true">
                    {indoor && (
                      <span className="block-indoor" style={bar(indoor, round.plan.start)} />
                    )}
                    <span
                      className={'block-outdoor-' + seasons[index]?.key}
                      style={bar(round.plan.start, round.end)}
                    />
                  </div>
                )}
                <small>
                  {round.quantity} {round.quantity === 1 ? 'plant' : 'plants'}
                  {indoor
                    ? ' · Start indoors ' + dateLabel(indoor)
                    : round.plan.start
                      ? (round.plan.method === 'transplant' ? ' · Transplant ' : ' · Direct sow ') +
                        dateLabel(round.plan.start)
                      : ''}
                </small>
                {round.harvest && (
                  <small>
                    Est. harvest {dateLabel(round.harvest)} – {dateLabel(round.end)}
                  </small>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <small className="block-legend">Striped · Indoors &nbsp;&nbsp; Solid · In the bed</small>
    </>
  );
}

export function ScheduledTasks({ rounds }: { rounds: PreviewRound[] }) {
  const tasks = rounds.flatMap((round) => round.tasks).sort((a, b) => a.date.localeCompare(b.date));
  if (!tasks.length) return null;
  return (
    <details className="block-tasks">
      <summary>View scheduled tasks</summary>
      <ul>
        {tasks.map((task, index) => (
          <li key={task.date + task.title + index}>
            <time dateTime={task.date}>
              <strong>{dateLabel(task.date)}</strong>
            </time>
            <span>{task.title}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
