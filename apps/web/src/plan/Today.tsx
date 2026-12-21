import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Droplets, NotebookPen, ShoppingBasket as Basket, Sprout } from 'lucide-react';
import { useProfile, useSyncedRows } from '@sproutscout/local-db';
import type { Planting } from '@sproutscout/shared';
import { shiftCalendarDay } from '@sproutscout/core';
import { monthNumber, monthRange, zoneWindows } from '../garden/dates.js';
import Weather from '../weather/Weather.js';
import { Editor, weight } from '../journal/Journal.js';
import TaskList, { type TaskData } from './TaskList.js';
import './today.css';

const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const label = (day: string) => date.format(Date.parse(day));
type Log = { quick: 'Watered' | 'Harvest' | 'Note'; planting?: Planting };

function suggestions({ plants, garden, today }: TaskData) {
  const week = Array.from({ length: 7 }, (_, i) => shiftCalendarDay(today, i));
  const ideas = [];
  const crops = new Set<string>();
  const { lastSpringFrost: spring, firstFallFrost: fall } = garden;
  for (const plant of plants.values()) {
    const cropId = plant.parentId ?? plant.slug;
    if (plant.lifeCycle === 'perennial' || crops.has(cropId)) continue;
    const windows = zoneWindows(plant, garden.hardinessZone);
    if (!windows) continue;
    for (const [method, title] of [
      ['directSow', 'Direct sow'],
      ['transplant', 'Transplant'],
      ['indoorSow', 'Start indoors'],
    ] as const) {
      const window = windows[method];
      const start = monthNumber(window?.start),
        end = monthNumber(window?.end);
      if (!start || !end) continue;
      const fits = week.some((day) => {
        const month = Number(day.slice(5, 7));
        if (!(start <= end ? month >= start && month <= end : month >= start || month <= end))
          return false;
        if (method === 'indoorSow' || plant.frostTolerant === true) return true;
        const md = day.slice(5);
        if (spring && fall && spring > fall) {
          if (md <= spring && md >= fall) return false;
        } else if ((spring && md <= spring) || (fall && md >= fall)) return false;
        if (!fall || !plant.daysToMaturity) return true;
        const nextFall = String(Number(day.slice(0, 4)) + (md >= fall ? 1 : 0)) + '-' + fall;
        return shiftCalendarDay(day, Math.ceil(plant.daysToMaturity)) < nextFall;
      });
      if (fits) {
        crops.add(cropId);
        ideas.push({ plant, title, range: monthRange(window) });
        break;
      }
    }
    if (ideas.length === 3) break;
  }
  return ideas;
}

export default function Today({
  showTasks,
  onOpenPlanting,
  ...data
}: TaskData & { showTasks: () => void; onOpenPlanting: (id: string) => void }) {
  const { garden, areas, plantings, plants, today } = data;
  const profile = useProfile();
  const metric = profile?.units !== 'imperial';
  const entries = useSyncedRows('journal_entries');
  const [log, setLog] = useState<Log>();
  const recent = entries
    ?.filter((e) => !e.deletedAt && e.gardenId === garden.id && e.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
  const crop = (p: Planting) => p.label || plants.get(p.plantId)?.commonName || p.plantId;
  const area = (id: string | null) => areas.find((a) => a.id === id)?.name;
  // Legacy plantings may have a maturity-derived task but no stored harvest start.
  const estimates = new Map(
    data.tasks
      .filter((t) => t.source === 'generated' && t.type === 'harvest' && t.plantingId)
      .map((t) => [t.plantingId, t.dueDate]),
  );
  const harvests = plantings
    .flatMap((p) => {
      const start = p.harvestStart ?? estimates.get(p.id);
      if (
        !start ||
        start > today ||
        p.status === 'removed' ||
        p.status === 'done' ||
        (p.transplantDate ?? p.sowDate ?? today) > today ||
        (p.removeDate && today > p.removeDate)
      )
        return [];
      const end = p.harvestEnd ?? p.removeDate ?? start;
      return today <= end ? [{ planting: p, start, end }] : [];
    })
    .sort((a, b) => a.end.localeCompare(b.end));
  const ideas = suggestions(data);
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="today-panel">
      <Weather garden={garden} metric={metric} summary />
      <div className="today-actions">
        <button onClick={() => setLog({ quick: 'Watered' })}>
          <Droplets />
          Log watering
        </button>
        <button onClick={() => setLog({ quick: 'Harvest' })}>
          <Basket />
          Record harvest
        </button>
        <button onClick={() => setLog({ quick: 'Note' })}>
          <NotebookPen />
          Add note
        </button>
      </div>
      <div className="today-columns">
        <TaskList {...data} dashboard={showTasks} />
        <div className="today-cards">
          <section>
            <h2>
              <Basket />
              Harvest estimates
            </h2>
            {!harvests.length && <p>No harvest windows open today.</p>}
            {(expanded ? harvests : harvests.slice(0, 3)).map(({ planting: p, start }) => (
              <div key={p.id} className="today-line">
                <button className="today-crop" onClick={() => onOpenPlanting(p.id)}>
                  {crop(p)}
                  <small>
                    {area(p.areaId)} · {label(start)}
                    {p.harvestEnd && p.harvestEnd !== start ? ' – ' + label(p.harvestEnd) : ''}
                  </small>
                </button>
                <button
                  aria-label={'Log harvest for ' + crop(p)}
                  onClick={() => setLog({ quick: 'Harvest', planting: p })}
                >
                  Log
                </button>
              </div>
            ))}
            {harvests.length > 3 && (
              <button onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Show fewer' : 'Show all ' + harvests.length}
              </button>
            )}
          </section>
          <section>
            <h2>
              <Sprout />
              Planting ideas this week
            </h2>
            {ideas.length ? (
              <>
                <p>Zone {garden.hardinessZone} · Check local conditions before planting.</p>
                {ideas.map(({ plant, title, range }) => (
                  <Link
                    key={plant.slug}
                    className="today-line"
                    to="/plants/$slug"
                    params={{ slug: plant.slug }}
                  >
                    <strong>{plant.commonName}</strong>
                    <small>
                      {title} · {range}
                    </small>
                  </Link>
                ))}
              </>
            ) : (
              <p>
                {garden.hardinessZone
                  ? 'No matching planting windows this week.'
                  : 'Set your garden zone for seasonal ideas.'}
              </p>
            )}
          </section>
          <section>
            <div className="bar">
              <h2>
                <NotebookPen />
                Recent activity
              </h2>
              <Link to="/journal">Journal</Link>
            </div>
            {recent?.length === 0 && <p>Log a note, watering or harvest to get started.</p>}
            {recent?.map((e) => {
              const p = plantings.find((row) => row.id === e.plantingId);
              return (
                <div className="today-entry" key={e.id}>
                  <small>
                    {[label(e.date), area(e.areaId), p && crop(p)].filter(Boolean).join(' · ')}
                  </small>
                  <div>
                    {e.text || (e.harvestWeightG !== null ? 'Harvest' : 'Photo')}
                    {e.harvestWeightG !== null && (
                      <strong> · {weight(e.harvestWeightG, metric)}</strong>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      </div>
      {log && (
        <Editor
          quick={log.quick}
          entry={null}
          initial={{ area: log.planting?.areaId ?? null, planting: log.planting?.id ?? null }}
          choices={{
            areas,
            plantings,
            names: new Map([...plants].map(([slug, p]) => [slug, p.commonName])),
          }}
          metric={metric}
          close={() => setLog(undefined)}
          gardenId={garden.id}
          today={today}
        />
      )}
    </div>
  );
}
