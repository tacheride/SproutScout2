import Season from './Season.js';
import { HistoryTools } from '../garden/history.js';
import { Link } from '@tanstack/react-router';
import { Sprout, ListChecks, Settings2, Download, X } from 'lucide-react';
import './season.css';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Snowflake } from 'lucide-react';
import {
  buildBedTimeline,
  buildCalendarItems,
  calendarDayDifference,
  calendarMonth,
  calendarMonthGrid,
  calendarWeek,
  calendarYear,
  groupCalendarDays,
  occupancyStartField,
  plantingCalendarName,
  shiftCalendarDay,
  type CalendarDay,
  type CalendarItem,
  type PlantingDateField,
} from '@sproutscout/core';
import type { Area, Garden, Planting, Task } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import './calendar.css';

export type CalendarProps = {
  garden: Garden;
  areas: Area[];
  plantings: Planting[];
  tasks: Task[];
  plants: Map<string, CatalogPlant>;
  today: string;
  onOpenPlanting: (id: string) => void;
  onOpenTask: (id: string) => void;
  onReschedule: (
    kind: 'planting' | 'task',
    id: string,
    date: string,
    field?: keyof Planting,
    shiftAll?: boolean,
  ) => void;
};

const views = ['Month', 'Week', 'Agenda', 'Bed timeline'] as const;
type View = (typeof views)[number];
type Reschedule = {
  kind: 'planting' | 'task';
  id: string;
  start: string;
  grabbedDate: string;
  field?: PlantingDateField;
  shiftAll?: boolean;
};

function formatter(options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat('en', { timeZone: 'UTC', ...options });
  return (date: string) => format.format(Date.parse(date));
}

const monthYear = formatter({ month: 'long', year: 'numeric' });
const monthDay = formatter({ month: 'short', day: 'numeric' });
const fullDay = formatter({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const weekday = formatter({ weekday: 'short' });
const monthName = formatter({ month: 'short' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function desktopDrag() {
  return window.matchMedia('(min-width: 768px)').matches;
}

function ClassicCalendar({
  view,
  garden,
  areas,
  plantings,
  tasks,
  plants,
  today,
  onOpenPlanting,
  onOpenTask,
  onReschedule,
}: CalendarProps & { view: View }) {
  const [selected, setSelected] = useState(today);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const drag = useRef<Reschedule | null>(null);
  const mode = view === 'Week' ? 'week' : view === 'Bed timeline' ? 'year' : 'month';
  const range =
    view === 'Month'
      ? calendarMonthGrid(selected)
      : view === 'Week'
        ? calendarWeek(selected)
        : view === 'Agenda'
          ? calendarMonth(selected)
          : calendarYear(selected);
  const { start, end } = range;

  const areaNames = useMemo(
    () => new Map<string, string>(areas.map(({ id, name }) => [id, name])),
    [areas],
  );
  const plantNames = useMemo(
    () => new Map([...plants].map(([id, plant]) => [id, plant.commonName])),
    [plants],
  );
  const perennials = useMemo(
    () =>
      new Set([...plants].filter(([, plant]) => plant.lifeCycle === 'perennial').map(([id]) => id)),
    [plants],
  );
  const items = useMemo(
    () =>
      buildCalendarItems({
        garden,
        plantings: view === 'Bed timeline' ? [] : plantings,
        tasks: view === 'Bed timeline' ? [] : tasks,
        plantNames,
        range: { start, end },
        snoozeTimezone: garden.timezone,
      }),
    [garden, plantings, tasks, plantNames, start, end, view],
  );
  const days = useMemo(
    () =>
      view === 'Bed timeline' ? [] : groupCalendarDays(items, { start, end }, view === 'Agenda'),
    [items, start, end, view],
  );
  const beds = useMemo(
    () =>
      view === 'Bed timeline' ? buildBedTimeline(areas, plantings, { start, end }, perennials) : [],
    [areas, plantings, start, end, perennials, view],
  );

  function navigate(direction: number) {
    if (view === 'Week') {
      setSelected(shiftCalendarDay(selected, direction * 7));
      return;
    }
    const date = new Date(calendarMonth(selected).start);
    date.setUTCMonth(date.getUTCMonth() + direction * (view === 'Bed timeline' ? 12 : 1));
    setSelected(date.toISOString().slice(0, 10));
  }

  function startDrag(event: DragEvent<HTMLButtonElement>, target: Reschedule) {
    if (!desktopDrag()) {
      event.preventDefault();
      return;
    }
    drag.current = target;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', target.start);
  }

  function endDrag() {
    drag.current = null;
    setDragOver(null);
  }

  function allowDrop(event: DragEvent, date: string) {
    if (!drag.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOver(date);
  }

  function drop(event: DragEvent, date: string) {
    const target = drag.current;
    if (!target) return;
    event.preventDefault();
    endDrag();
    const duration = calendarDayDifference(target.grabbedDate, date);
    if (duration !== 0)
      onReschedule(
        target.kind,
        target.id,
        shiftCalendarDay(target.start, duration),
        target.field,
        target.shiftAll,
      );
  }

  function calendarItem(item: CalendarItem, date: string, compact = false) {
    const area = item.areaId && areaNames.get(item.areaId);
    const details = [
      area,
      item.end > item.start && `${monthDay(item.start)} – ${monthDay(item.end)}`,
    ]
      .filter(Boolean)
      .join(' · ');
    const tone =
      item.kind === 'planting' && item.field.startsWith('harvest') ? 'harvest' : item.kind;
    const className = `plan-cal-event plan-cal-${tone}${compact ? ' is-compact' : ''}`;
    const content = (
      <>
        {item.kind === 'frost' ? (
          <Snowflake aria-hidden="true" size={15} />
        ) : item.kind === 'task' && item.completed ? (
          <Check aria-hidden="true" size={15} />
        ) : (
          <span aria-hidden="true" className="plan-cal-dot" />
        )}
        <span className="plan-cal-event-label">
          <span>{item.title}</span>
          {!compact && details && <small>{details}</small>}
        </span>
      </>
    );
    if (item.kind === 'frost')
      return (
        <div className={className} key={item.id}>
          {content}
        </div>
      );
    const target =
      item.kind === 'task'
        ? { kind: item.kind, id: item.taskId, start: item.start, grabbedDate: date }
        : {
            kind: item.kind,
            id: item.plantingId,
            start: item.start,
            grabbedDate: date,
            field: item.field,
          };
    const movable = item.kind === 'planting' || !item.completed;
    return (
      <button
        type="button"
        key={item.id}
        className={className}
        title={item.title}
        draggable={movable}
        onDragStart={(event) => startDrag(event, target)}
        onDragEnd={endDrag}
        onClick={() =>
          item.kind === 'task' ? onOpenTask(item.taskId) : onOpenPlanting(item.plantingId)
        }
      >
        {content}
      </button>
    );
  }

  function dayList(day: CalendarDay) {
    return (
      <section
        className="plan-cal-day-list"
        key={day.date}
        data-date={day.date}
        data-drop={dragOver === day.date}
        onDragOver={(event) => allowDrop(event, day.date)}
        onDrop={(event) => drop(event, day.date)}
      >
        <div className="plan-cal-day-heading">
          <time dateTime={day.date}>
            {weekday(day.date)}, {monthDay(day.date)}
          </time>
          {day.date === today && <span>Today</span>}
        </div>
        {day.items.length ? (
          day.items.map((item) => calendarItem(item, day.date))
        ) : (
          <p className="plan-cal-empty-day">Nothing scheduled</p>
        )}
      </section>
    );
  }

  function timeline() {
    const total = calendarDayDifference(start, end) + 1;
    const monthWidths = Array.from({ length: 12 }, (_, i) => {
      const date = `${start.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`;
      const last = calendarMonth(date).end;
      return { date, days: calendarDayDifference(date, last) + 1 };
    });
    const position = (date: string) => (100 * calendarDayDifference(start, date)) / total;
    const markers = items.map((item) => ({ date: item.start, title: item.title, frost: true }));
    if (today >= start && today <= end) markers.push({ date: today, title: 'Today', frost: false });
    const atPointer = (event: DragEvent, element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      const day = Math.floor((total * (event.clientX - rect.left)) / rect.width);
      return shiftCalendarDay(start, Math.max(0, Math.min(total - 1, day)));
    };
    return (
      <div
        className="plan-cal-timeline"
        tabIndex={0}
        role="region"
        aria-label="Bed occupancy by month"
      >
        <div className="plan-cal-bed-row">
          <div className="plan-cal-bed-label">Area</div>
          <div className="plan-cal-track plan-cal-month-track">
            {monthWidths.map(({ date, days }) => (
              <span key={date} style={{ flexBasis: `${(100 * days) / total}%` }}>
                {monthName(date)}
              </span>
            ))}
          </div>
        </div>
        {beds.map(({ area, bars, lanes }) => (
          <div className="plan-cal-bed-row" key={area.id}>
            <div className="plan-cal-bed-label">{area.name}</div>
            <div
              className="plan-cal-track"
              style={{ minHeight: 16 + lanes * 36 }}
              data-bed-track={area.id}
              onDragOver={(event) => allowDrop(event, atPointer(event, event.currentTarget))}
              onDrop={(event) => drop(event, atPointer(event, event.currentTarget))}
            >
              {monthWidths.slice(1).map(({ date }) => (
                <span
                  className="plan-cal-month-line"
                  aria-hidden="true"
                  key={date}
                  style={{ left: `${position(date)}%` }}
                />
              ))}
              {markers.map(({ date, title, frost }) => (
                <span
                  className={`plan-cal-marker${frost ? ' is-frost' : ''}`}
                  key={title}
                  style={{ left: `${position(date)}%` }}
                  title={`${title} · ${monthDay(date)}`}
                />
              ))}
              {bars.map(({ planting, start: first, end: last, startDate, lane }) => {
                const name = plantingCalendarName(planting, plantNames);
                return (
                  <button
                    type="button"
                    className="plan-cal-bar"
                    key={planting.id}
                    title={`${name} · ${monthDay(first)} – ${monthDay(last)}`}
                    style={{
                      left: `${position(first)}%`,
                      width: `${(100 * (calendarDayDifference(first, last) + 1)) / total}%`,
                      top: 8 + lane * 36,
                    }}
                    onClick={() => onOpenPlanting(planting.id)}
                    draggable
                    onDragEnd={endDrag}
                    onDragStart={(event) =>
                      startDrag(event, {
                        kind: 'planting',
                        id: planting.id,
                        start: startDate,
                        grabbedDate: atPointer(event, event.currentTarget.parentElement!),
                        field: occupancyStartField(planting),
                        shiftAll: true,
                      })
                    }
                  >
                    {name}
                  </button>
                );
              })}
              {dragOver && (
                <span
                  className="plan-cal-marker is-drop"
                  style={{ left: `${position(dragOver)}%` }}
                />
              )}
            </div>
          </div>
        ))}
        {!beds.length && (
          <p className="plan-cal-empty-day">Add an area to see its planting timeline.</p>
        )}
      </div>
    );
  }

  return (
    <section className="plan-cal" aria-label="Garden calendar">
      <div className="plan-cal-panel">
        <div className="plan-cal-toolbar">
          <h2 aria-live="polite">
            {view === 'Bed timeline'
              ? selected.slice(0, 4)
              : view === 'Week'
                ? `${monthDay(start)} – ${monthDay(end)}, ${end.slice(0, 4)}`
                : monthYear(selected)}
          </h2>
          <div className="plan-cal-controls">
            <button type="button" className="plan-cal-today" onClick={() => setSelected(today)}>
              Today
            </button>
            <button type="button" aria-label={`Previous ${mode}`} onClick={() => navigate(-1)}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" aria-label={`Next ${mode}`} onClick={() => navigate(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
        {view === 'Month' && (
          <>
            <div className="plan-cal-month">
              {weekdays.map((day) => (
                <span className="plan-cal-weekday" key={day}>
                  {day}
                </span>
              ))}
              {days.map(({ date, items }) => (
                <div
                  className="plan-cal-cell"
                  key={date}
                  data-date={date}
                  data-selected={date === selected}
                  data-outside={date.slice(0, 7) !== selected.slice(0, 7)}
                  data-drop={dragOver === date}
                  onDragOver={(event) => allowDrop(event, date)}
                  onDrop={(event) => drop(event, date)}
                >
                  <button
                    type="button"
                    aria-pressed={date === selected}
                    aria-current={date === today ? 'date' : undefined}
                    aria-label={`${fullDay(date)}, ${items.length} ${items.length === 1 ? 'event' : 'events'}`}
                    className="plan-cal-day"
                    onClick={() => setSelected(date)}
                  >
                    <time dateTime={date}>{Number(date.slice(8))}</time>
                    <span className="plan-cal-dots" aria-hidden="true">
                      {items.slice(0, 3).map((item) => (
                        <span key={item.id} className={`plan-cal-dot plan-cal-${item.kind}`} />
                      ))}
                    </span>
                  </button>
                  <div className="plan-cal-cell-items">
                    {items.slice(0, 2).map((item) => calendarItem(item, date, true))}
                    {items.length > 2 && (
                      <button
                        type="button"
                        className="plan-cal-more"
                        onClick={() => setSelected(date)}
                      >
                        +{items.length - 2} more
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="plan-cal-selected-list">
              {days.filter((day) => day.date === selected).map(dayList)}
            </div>
          </>
        )}
        {view === 'Week' && <div className="plan-cal-week">{days.map(dayList)}</div>}
        {view === 'Agenda' &&
          (days.length ? (
            <div className="plan-cal-agenda">{days.map(dayList)}</div>
          ) : (
            <div className="plan-cal-empty">
              <CalendarDays size={24} aria-hidden="true" />
              <p>Nothing scheduled this month</p>
            </div>
          ))}
        {view === 'Bed timeline' && (
          <>
            {timeline()}
            <div className="plan-cal-legend">
              {today >= start && today <= end && (
                <span className="plan-cal-planting">
                  <i />
                  Today · {monthDay(today)}
                </span>
              )}
              {items.map((item) => (
                <span className="plan-cal-frost" key={item.id}>
                  <Snowflake size={14} aria-hidden="true" />
                  {item.title} · {monthDay(item.start)}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export default function Calendar({
  onTasks,
  onExport,
  ...props
}: CalendarProps & { onTasks: () => void; onExport: () => void }) {
  const [view, setView] = useState<View | 'Season'>('Season');
  const sheet = useRef<HTMLDialogElement>(null);
  const season = ['Winter', 'Spring', 'Summer', 'Fall'][
    (Math.floor(Number(props.today.slice(5, 7)) / 3) +
      (props.garden.latitude != null && props.garden.latitude < 0 ? 2 : 0)) %
      4
  ];
  return (
    <div className="calendar-screen">
      <header className="season-head">
        <Link to="/garden" aria-label="SproutScout home">
          <Sprout aria-hidden="true" />
        </Link>
        <h1>Calendar</h1>
        <span className="season-zone">
          {season}
          {props.garden.hardinessZone ? ' · Zone ' + props.garden.hardinessZone : ''}
        </span>
        <button onClick={onTasks} className="back-to-tasks">
          <ListChecks />
          Tasks
        </button>
        <button
          aria-label="Calendar views and tools"
          title="Calendar views and tools"
          onClick={() => sheet.current?.showModal()}
        >
          <Settings2 />
        </button>
      </header>
      <dialog className="history-sheet" ref={sheet} aria-label="Calendar views and tools">
        <div className="bar">
          <h2>Calendar view</h2>
          <button aria-label="Close views" onClick={() => sheet.current?.close()}>
            <X />
          </button>
        </div>
        {(['Season', ...views] as const).map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            onClick={() => {
              setView(name);
              sheet.current?.close();
            }}
          >
            {name}
          </button>
        ))}
        <button
          onClick={() => {
            onExport();
            sheet.current?.close();
          }}
        >
          <Download /> Export calendar
        </button>
        <HistoryTools />
      </dialog>
      {view === 'Season' ? <Season {...props} /> : <ClassicCalendar {...props} view={view} />}
    </div>
  );
}
