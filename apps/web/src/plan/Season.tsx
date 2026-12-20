import { taskWindow } from '../garden/dates.js';
import { useMemo } from 'react';
import { Check, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import type { Planting, Task } from '@sproutscout/shared';
import { calendarToday, shiftCalendarDay } from '@sproutscout/core';
import type { CalendarProps } from './Calendar.js';
import { PlantArt } from '../PlantArt.js';
import { taskTypeLabels } from './TaskAddSheet.js';

type Dated = { task: Task; day: string };
const monthLabel = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const short = (day: string) => dayLabel.format(Date.parse(day));
function month(day: string, offset: number) {
  const date = new Date(day.slice(0, 7) + '-01');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}
type Phase = { name: 'Start' | 'Harden' | 'Grow' | 'Harvest'; start: string; end: string };
const phaseLabel = {
  Start: 'Start indoors',
  Harden: 'Harden off',
  Grow: 'Growing',
  Harvest: 'Harvest',
};
const plantingDay = (row: Planting) => row.transplantDate ?? row.sowDate ?? row.sowIndoorDate;
const phaseDates = (phase: Phase) =>
  short(phase.start) + (phase.end === phase.start ? '' : ' – ' + short(phase.end));
function phases(row: Planting, tasks: Dated[]) {
  const list: Phase[] = [];
  const dateFor = (type: Task['type']) =>
    tasks.find((t) => t.task.type === type && t.task.source === 'generated')?.task.dueDate;
  const first = row.method === 'transplant' ? row.transplantDate : row.sowDate;
  const indoor = row.method === 'transplant' ? (row.sowIndoorDate ?? dateFor('seed_start')) : null;
  const harden = row.method === 'transplant' ? dateFor('harden_off') : undefined;
  const outside = harden && first && harden < first ? harden : first;
  const harvest = row.harvestStart ?? dateFor('harvest');
  const last = row.harvestEnd ?? row.removeDate;
  if (indoor)
    list.push({
      name: 'Start',
      start: indoor,
      end: outside && outside > indoor ? shiftCalendarDay(outside, -1) : indoor,
    });
  if (harden && first && harden < first)
    list.push({ name: 'Harden', start: harden, end: shiftCalendarDay(first, -1) });
  if (first) {
    const stop = harvest && harvest > first ? shiftCalendarDay(harvest, -1) : last;
    list.push({ name: 'Grow', start: first, end: stop && stop >= first ? stop : first });
  }
  if (harvest || row.harvestEnd) {
    const start = harvest ?? row.harvestEnd!;
    list.push({ name: 'Harvest', start, end: last && last >= start ? last : start });
  }
  return list;
}
function TaskLine({
  entry,
  open,
  area,
}: {
  entry: Dated;
  open: (id: string) => void;
  area?: string | undefined;
}) {
  const { task, day } = entry;
  return (
    <button className="season-task" onClick={() => open(task.id)}>
      <span>
        {task.completedAt && <Check aria-label="Complete" />}
        {task.title}
        <small>
          {[
            taskTypeLabels[task.type],
            area,
            task.completedAt ? 'Completed' : task.snoozedUntil ? 'Snoozed' : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
        {task.notes && <small>{task.notes}</small>}
      </span>
      <time dateTime={day}>{short(day)}</time>
    </button>
  );
}
export default function Season({
  plants,
  areas,
  plantings,
  tasks,
  garden,
  today,
  onOpenPlanting,
  onOpenTask,
  start: windowStart,
  type: selected,
  onStart: move,
  onType: filter,
}: CalendarProps & {
  start: string | undefined;
  type: Task['type'] | undefined;
  onStart: (date: string | undefined) => void;
  onType: (type: Task['type'] | undefined) => void;
}) {
  const start = windowStart ? month(windowStart, 0) : month(today, -1);
  const months = Array.from({ length: 4 }, (_, i) => month(start, i));
  const until = month(start, 4);
  const inRange = (day: string) => day >= start && day < until;
  const areaNames = new Map<string, string>(areas.map((a) => [a.id, a.name]));
  const dated = useMemo(
    () =>
      tasks
        .map((task) => {
          const snooze =
            task.snoozedUntil && !task.completedAt
              ? calendarToday(garden.timezone, new Date(task.snoozedUntil))
              : null;
          return { task, day: snooze && snooze > task.dueDate ? snooze : task.dueDate };
        })
        .sort((a, b) => a.day.localeCompare(b.day) || a.task.title.localeCompare(b.task.title)),
    [tasks, garden.timezone],
  );
  const types = [
    ...new Set([
      ...dated.filter((e) => inRange(e.day)).map((e) => e.task.type),
      ...(selected ? [selected] : []),
    ]),
  ].sort((a, b) => taskTypeLabels[a].localeCompare(taskTypeLabels[b]));
  const matches = (e: Dated) => inRange(e.day) && (!selected || selected === e.task.type);
  const grouped = new Map<string, Dated[]>();
  const standalone: Dated[] = [];
  const ids = new Set<string>(plantings.map((p) => p.id));
  for (const entry of dated) {
    const id = entry.task.plantingId;
    if (id && ids.has(id)) {
      const list = grouped.get(id) ?? [];
      list.push(entry);
      grouped.set(id, list);
    } else if (matches(entry)) standalone.push(entry);
  }
  const groups = new Map<string, Planting[]>();
  for (const row of plantings) {
    const key = row.successionGroupId ?? row.id;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const cards = [...groups.entries()]
    .flatMap(([key, series]) => {
      series.sort(
        (a, b) =>
          (plantingDay(a) ?? '').localeCompare(plantingDay(b) ?? '') || a.id.localeCompare(b.id),
      );
      const rounds = series.flatMap((row, index) => {
        const linked = grouped.get(row.id) ?? [];
        const dates = phases(row, linked);
        const spans = dates.filter((p) => p.start < until && p.end >= start);
        const prep = linked.filter(
          (e) =>
            e.task.source === 'generated' &&
            ['seed_start', 'harden_off', 'plant'].includes(e.task.type),
        );
        // Keep the full preparation sequence together only in months with a
        // preparation task. Harvest-only months must not repeat old work.
        const showPrep = !selected && prep.some((entry) => inRange(entry.day));
        const events = linked.filter((e) => matches(e) || (showPrep && prep.includes(e)));
        if (!events.length && (selected || !spans.length)) return [];
        return [
          {
            row,
            dates,
            spans,
            events,
            prep: showPrep ? prep : [],
            number: index + 1,
            plantOn: plantingDay(row),
          },
        ];
      });
      if (!rounds.length) return [];
      const row = series[0]!;
      const name = row.label || plants.get(row.plantId)?.commonName || row.plantId;
      return [
        { key, name, row, rounds, count: series.length, sort: plantingDay(rounds[0]!.row) ?? '' },
      ];
    })
    .sort((a, b) => a.sort.localeCompare(b.sort) || a.name.localeCompare(b.name));
  const otherPrep = dated.filter(
    (e) =>
      !e.task.completedAt &&
      e.task.source === 'generated' &&
      ['seed_start', 'harden_off', 'plant'].includes(e.task.type) &&
      (!selected || e.task.type === selected),
  );
  const jump =
    otherPrep.find((e) => e.day >= until) ?? otherPrep.filter((e) => e.day < start).at(-1);
  const upcoming = dated.find((e) => matches(e) && !e.task.completedAt && e.day >= today);
  const remaining = standalone.filter((e) => e !== upcoming);
  function position(day: string) {
    if (day <= start) return 0;
    if (day >= until) return 100;
    const index = months.findIndex((m) => m.slice(0, 7) === day.slice(0, 7));
    const length = Number(shiftCalendarDay(month(day, 1), -1).slice(8));
    return (index + (Number(day.slice(8)) - 1) / length) * 25;
  }
  function track(spans: Phase[]) {
    return (
      <div className="stage-track" aria-hidden="true">
        {spans.map((phase) => {
          const left = Math.min(position(phase.start), 97);
          const width = position(shiftCalendarDay(phase.end, 1)) - left;
          return (
            <span
              key={phase.name}
              data-stage={phase.name}
              title={`${phaseLabel[phase.name]} · ${phaseDates(phase)}`}
              style={{ left: left + '%', width: Math.max(width, 3) + '%' }}
            />
          );
        })}
        {inRange(today) && <i style={{ left: position(today) + '%' }} />}
      </div>
    );
  }
  return (
    <section className="season" aria-label="Garden calendar">
      {types.length > 0 && (
        <div className="season-filters" role="group" aria-label="Filter calendar by task type">
          <button aria-pressed={!selected} onClick={() => selected && filter(undefined)}>
            All
          </button>
          {types.map((type) => (
            <button
              key={type}
              aria-pressed={selected === type}
              onClick={() => selected !== type && filter(type)}
            >
              {taskTypeLabels[type]}
            </button>
          ))}
        </div>
      )}
      <div className="season-nav">
        <button aria-label="Previous four months" onClick={() => move(month(start, -4))}>
          <ChevronLeft />
        </button>
        <div className="season-months" aria-live="polite">
          {months.map((m, i) => (
            <span key={m}>
              {monthLabel.format(Date.parse(m))}
              {(!i || m.endsWith('-01-01')) && <small> {m.slice(0, 4)}</small>}
            </span>
          ))}
        </div>
        <button aria-label="Next four months" onClick={() => move(month(start, 4))}>
          <ChevronRight />
        </button>
      </div>
      <div className="season-grid">
        {inRange(today) ? (
          <span
            className="season-today"
            style={{ left: Math.min(93, Math.max(7, position(today))) + '%' }}
          >
            Today
          </span>
        ) : (
          <button className="season-now" onClick={() => move(undefined)}>
            Back to today
          </button>
        )}
        {cards.map(({ key, row, name, rounds, count }) => (
          <details key={key} className="crop-card">
            <summary>
              <div className="crop-name">
                <PlantArt plant={row.plantId} size={40} />
                <div>
                  <strong>{name}</strong>
                  <span>
                    {areaNames.get(row.areaId)}
                    {count > 1 && ` · ${count} rounds`}
                  </span>
                </div>
                <ChevronDown className="crop-chevron" aria-hidden="true" />
              </div>
              {rounds.some(({ spans }) => spans.length) && (
                <>
                  <div className="crop-months" aria-hidden="true">
                    {months.map((date) => (
                      <span key={date}>{monthLabel.format(Date.parse(date))}</span>
                    ))}
                  </div>
                  <div className="crop-tracks">
                    {rounds
                      .filter(({ spans }) => spans.length)
                      .map(({ row, spans }) => (
                        <div key={row.id}>{track(spans)}</div>
                      ))}
                  </div>
                  <div className="stage-key">
                    {(['Start', 'Harden', 'Grow', 'Harvest'] as const)
                      .filter((stage) =>
                        rounds.some(({ spans }) => spans.some((phase) => phase.name === stage)),
                      )
                      .map((stage) => (
                        <span key={stage}>
                          <i data-stage={stage} aria-hidden="true" />
                          {phaseLabel[stage]}
                        </span>
                      ))}
                  </div>
                </>
              )}
              {count === 1 && !selected && rounds[0]!.prep.length > 0 && (
                <div className="season-windows">
                  {rounds[0]!.prep.map(({ task, day }) => {
                    const plant = plants.get(row.plantId);
                    return (
                      <div key={task.id}>
                        <span>
                          {(plant && taskWindow(task.type, row, plant, garden)) ||
                            taskTypeLabels[task.type]}
                        </span>
                        <time dateTime={day}>{short(day)}</time>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="crop-next">
                {count > 1 ? 'View round dates' : 'View growing dates'}
              </div>
            </summary>
            <div className="season-details">
              {rounds.map(({ row, dates, events, number, plantOn }) => (
                <div className="season-round" key={row.id}>
                  {count > 1 && (
                    <h3>
                      Round {number}
                      {plantOn && ` · Plant ${short(plantOn)}`}
                    </h3>
                  )}
                  {dates.map((p) => (
                    <div className="phase-dates" key={p.name}>
                      <span data-stage={p.name}>{phaseLabel[p.name]}</span>
                      {phaseDates(p)}
                    </div>
                  ))}
                  {events.map((e) => (
                    <TaskLine key={e.task.id} entry={e} open={onOpenTask} />
                  ))}
                  <button className="open-crop" onClick={() => onOpenPlanting(row.id)}>
                    {count > 1 ? `Open round ${number}` : 'Open planting'}{' '}
                    <ChevronRight aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </details>
        ))}
        {!cards.length && !standalone.length && (
          <div className="season-empty">
            No plantings or tasks for these months.
            {jump && (
              <button onClick={() => move(month(jump.day, 0))}>
                Show {jump.task.title} · {short(jump.day)}, {jump.day.slice(0, 4)}
              </button>
            )}
          </div>
        )}
      </div>
      {upcoming && (
        <section className="season-extras season-upcoming">
          <h2>Up next</h2>
          <TaskLine
            entry={upcoming}
            open={onOpenTask}
            area={areaNames.get(upcoming.task.areaId ?? '')}
          />
        </section>
      )}
      {remaining.length > 0 && (
        <section className="season-extras">
          <h2>Garden tasks</h2>
          {remaining.map((e) => (
            <TaskLine
              key={e.task.id}
              entry={e}
              area={areaNames.get(e.task.areaId ?? '')}
              open={onOpenTask}
            />
          ))}
        </section>
      )}
    </section>
  );
}
