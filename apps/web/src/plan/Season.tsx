import { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ChevronDown, CalendarCheck2 } from 'lucide-react';
import type { Planting, Task } from '@sproutscout/shared';
import { calendarToday, shiftCalendarDay } from '@sproutscout/core';
import type { CalendarProps } from './Calendar.js';
import { iconFor } from '../garden/scene.js';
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
type Phase = { name: 'Start' | 'Grow' | 'Harvest'; start: string; end: string };
function phases(row: Planting, tasks: Dated[]) {
  const list: Phase[] = [];
  const dateFor = (type: Task['type']) =>
    tasks.find((t) => t.task.type === type && t.task.source === 'generated')?.task.dueDate;
  const first = row.method === 'transplant' ? row.transplantDate : row.sowDate;
  const indoor = row.method === 'transplant' ? (row.sowIndoorDate ?? dateFor('seed_start')) : null;
  const harvest = row.harvestStart ?? dateFor('harvest');
  const last = row.harvestEnd ?? row.removeDate;
  if (indoor)
    list.push({
      name: 'Start',
      start: indoor,
      end: first && first > indoor ? shiftCalendarDay(first, -1) : indoor,
    });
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
}: CalendarProps) {
  const [choice, filter] = useState<Task['type'] | null>(null);
  const [offset, move] = useState(-1);
  const months = Array.from({ length: 4 }, (_, i) => month(today, offset + i));
  const start = months[0]!,
    until = month(start, 4);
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
  const types = [...new Set(dated.filter((e) => inRange(e.day)).map((e) => e.task.type))].sort(
    (a, b) => taskTypeLabels[a].localeCompare(taskTypeLabels[b]),
  );
  const selected = choice && types.includes(choice) ? choice : null;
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
  const rows = plantings
    .flatMap((row) => {
      const linked = grouped.get(row.id) ?? [];
      const spans = phases(row, linked).filter((p) => p.start < until && p.end >= start);
      const events = linked.filter(matches);
      if (!events.length && (selected || !spans.length)) return [];
      const plant = plants.get(row.plantId);
      const next = events.find((e) => !e.task.completedAt) ?? events[0];
      return [{ row, spans, events, plant, next }];
    })
    .sort((a, b) =>
      (a.next?.day ?? a.spans[0]?.start ?? '').localeCompare(
        b.next?.day ?? b.spans[0]?.start ?? '',
      ),
    );
  const upcoming = dated.find((e) => matches(e) && !e.task.completedAt && e.day >= today);
  function position(day: string) {
    if (day <= start) return 0;
    if (day >= until) return 100;
    const index = months.findIndex((m) => m.slice(0, 7) === day.slice(0, 7));
    const length = Number(shiftCalendarDay(month(day, 1), -1).slice(8));
    return (index + (Number(day.slice(8)) - 1) / length) * 25;
  }
  function jump(delta: number) {
    move(delta);
    filter(null);
  }
  return (
    <section className="season" aria-label="Garden calendar">
      {types.length > 0 && (
        <div className="season-filters" role="group" aria-label="Filter calendar by task type">
          <button aria-pressed={!selected} onClick={() => filter(null)}>
            All
          </button>
          {types.map((type) => (
            <button key={type} aria-pressed={selected === type} onClick={() => filter(type)}>
              {taskTypeLabels[type]}
            </button>
          ))}
        </div>
      )}
      <div className="season-nav">
        <button aria-label="Previous four months" onClick={() => jump(offset - 4)}>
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
        <button aria-label="Next four months" onClick={() => jump(offset + 4)}>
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
          <button className="season-now" onClick={() => jump(-1)}>
            Back to today
          </button>
        )}
        {rows.map(({ row, spans, events, plant, next }) => {
          const name = row.label || plant?.commonName || row.plantId;
          return (
            <details key={row.id} className="crop-card">
              <summary>
                <div className="crop-name">
                  <span aria-hidden="true">{plant ? iconFor(plant) : '🌱'}</span>
                  <div>
                    <strong>{name}</strong> · {areaNames.get(row.areaId)}
                  </div>
                  <ChevronDown />
                </div>
                {spans.length > 0 && (
                  <div className="stage-track">
                    {spans.map((p) => {
                      const left = position(p.start),
                        width = position(shiftCalendarDay(p.end, 1)) - left;
                      const label =
                        p.name +
                        ' · ' +
                        short(p.start) +
                        (p.end === p.start ? '' : ' – ' + short(p.end));
                      return (
                        <span
                          key={p.name}
                          data-stage={p.name}
                          title={label}
                          aria-label={label}
                          style={{
                            left: Math.min(left, 97) + '%',
                            width: Math.max(width, 3) + '%',
                          }}
                        >
                          {width >= (p.name === 'Harvest' ? 25 : 19) ? p.name : ''}
                        </span>
                      );
                    })}
                    {inRange(today) && <i style={{ left: position(today) + '%' }} />}
                  </div>
                )}
                {next ? (
                  <div className="crop-next">
                    {next.task.completedAt ? '✓ ' : next.day < today ? 'Overdue · ' : ''}
                    {next.task.source === 'generated'
                      ? taskTypeLabels[next.task.type]
                      : next.task.title}{' '}
                    · {short(next.day)}
                    {events.length > 1 ? ' · ' + events.length + ' tasks' : ''}
                  </div>
                ) : (
                  <div className="crop-next">View growing dates</div>
                )}
              </summary>
              <div className="season-details">
                {spans.map((p) => (
                  <div className="phase-dates" key={p.name}>
                    <span data-stage={p.name}>{p.name}</span>
                    {short(p.start)}
                    {p.start !== p.end ? ' – ' + short(p.end) : ''}
                  </div>
                ))}
                {events.map((e) => (
                  <TaskLine key={e.task.id} entry={e} open={onOpenTask} />
                ))}
                <button className="open-crop" onClick={() => onOpenPlanting(row.id)}>
                  Open planting <ChevronRight />
                </button>
              </div>
            </details>
          );
        })}
        {!rows.length && !standalone.length && (
          <p className="season-empty">No plantings or tasks for these months.</p>
        )}
      </div>
      {standalone.length > 0 && (
        <section className="season-extras">
          <h2>Garden tasks</h2>
          {standalone.map((e) => (
            <TaskLine
              key={e.task.id}
              entry={e}
              area={areaNames.get(e.task.areaId ?? '')}
              open={onOpenTask}
            />
          ))}
        </section>
      )}
      {upcoming && (
        <button className="season-upcoming" onClick={() => onOpenTask(upcoming.task.id)}>
          <CalendarCheck2 />
          <span>
            <strong>Up next</strong> · {upcoming.task.title} ·{' '}
            <time dateTime={upcoming.day}>{short(upcoming.day)}</time>
          </span>
        </button>
      )}
    </section>
  );
}
