import { taskWindow } from '../garden/dates.js';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  CalendarClock,
  Check,
  CircleCheck,
  ClipboardList,
  ListChecks,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { type HarvestPhotos, completionEdits, HarvestSheet } from './Completion.js';
import { useProfile, type Edit } from '@sproutscout/local-db';
import { type Area, type Garden, type Planting, type Task } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { PlantArt } from '../PlantArt.js';
import { shiftDay } from '../garden/dates.js';
import { change } from '../garden/history.js';
import { taskTypeLabels } from './TaskAddSheet.js';
import { CompletionTime, TaskAvatar, type TaskHousehold } from './TaskPeople.js';
import './task-list.css';

export type TaskData = {
  garden: Garden;
  areas: Area[];
  plantings: Planting[];
  plants: Map<string, CatalogPlant>;
  tasks: Task[];
  today: string;
  household: TaskHousehold;
  onOpenTask: (id: string) => void;
};
type TaskListProps = TaskData &
  (
    | {
        dashboard: () => void;
        areaFilter?: never;
        typeFilter?: never;
        onAreaFilter?: never;
        onTypeFilter?: never;
      }
    | {
        dashboard?: never;
        areaFilter: string;
        typeFilter: Task['type'] | undefined;
        onAreaFilter: (area: string) => void;
        onTypeFilter: (type: string) => void;
      }
  );

function dayInZone(date: Date, formatter: Intl.DateTimeFormat) {
  const parts = new Map(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.get('year')?.padStart(4, '0')}-${parts.get('month')}-${parts.get('day')}`;
}

function startOfGardenDay(day: string, formatter: Intl.DateTimeFormat) {
  const midnightUtc = Date.parse(`${day}T00:00:00Z`);
  const dayMs = 86_400_000;
  let first = midnightUtc - dayMs;
  let last = midnightUtc + dayMs * 2;
  // Find the first instant on or after the local date, including offset changes at midnight.
  while (first < last) {
    const midpoint = Math.floor((first + last) / 2);
    if (dayInZone(new Date(midpoint), formatter) < day) first = midpoint + 1;
    else last = midpoint;
  }
  return new Date(first).toISOString();
}

function TaskRow({
  task,
  date,
  area,
  plant,
  guidance,
  assignee,
  completer,
  timezone,
  selecting,
  selected,
  busy,
  open,
  select,
  complete,
  snooze,
}: {
  task: Task;
  date: string;
  area: string | undefined;
  plant: string | undefined;
  guidance: string;
  assignee: string | undefined;
  completer: string | undefined;
  timezone: string;
  selecting: boolean;
  selected: boolean;
  busy: boolean;
  open: () => void;
  select: () => void;
  complete: () => void;
  snooze: () => void;
}) {
  const start = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(0);
  useEffect(() => () => clearTimeout(hold.current), []);

  function resetGesture() {
    clearTimeout(hold.current);
    start.current = undefined;
    setOffset(0);
  }

  function beginGesture(event: PointerEvent<HTMLDivElement>) {
    suppressClick.current = false;
    if (
      !event.isPrimary ||
      event.pointerType === 'mouse' ||
      busy ||
      selecting ||
      task.completedAt ||
      (event.target instanceof Element && event.target.closest('.plan-task-actions'))
    )
      return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
    hold.current = setTimeout(() => {
      suppressClick.current = true;
      resetGesture();
      select();
    }, 500);
  }

  function moveGesture(event: PointerEvent<HTMLDivElement>) {
    const origin = start.current;
    if (!origin || origin.id !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(hold.current);
    if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
      resetGesture();
      return;
    }
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      setOffset(Math.max(-88, Math.min(88, dx)));
    }
  }

  function endGesture(event: PointerEvent<HTMLDivElement>) {
    const origin = start.current;
    if (!origin || origin.id !== event.pointerId) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    resetGesture();
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    suppressClick.current = true;
    if (dx > 0) complete();
    else snooze();
  }

  return (
    <li className="plan-task-row" data-task-id={task.id} data-swiping={offset !== 0}>
      {offset !== 0 && (
        <div
          className={`plan-task-swipe-preview ${offset > 0 ? 'is-complete' : 'is-snooze'}`}
          aria-hidden="true"
        >
          {offset > 0 ? <Check /> : <CalendarClock />}
        </div>
      )}
      <div
        className="plan-task-row-content"
        data-selected={selected}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
        onPointerDown={beginGesture}
        onPointerMove={moveGesture}
        onPointerUp={endGesture}
        onPointerCancel={resetGesture}
        onContextMenu={(event) => {
          if (start.current || suppressClick.current) event.preventDefault();
        }}
        onClickCapture={(event) => {
          if (suppressClick.current && event.detail > 0) {
            suppressClick.current = false;
            event.stopPropagation();
            event.preventDefault();
          }
        }}
      >
        {selecting && !task.completedAt && (
          <label className="plan-task-select-box">
            <input
              type="checkbox"
              checked={selected}
              aria-label={`Select ${task.title}`}
              onChange={select}
            />
          </label>
        )}
        {!selecting && (
          <div className="plan-task-art" aria-hidden="true">
            {plant ? <PlantArt plant={plant} size={38} /> : <ClipboardList />}
          </div>
        )}
        <button
          type="button"
          className="plan-task-title"
          onClick={selecting && !task.completedAt ? select : open}
        >
          {task.title}
        </button>
        <small className="plan-task-meta">
          {guidance || taskTypeLabels[task.type]}
          {area ? ` · ${area}` : ''} ·{' '}
          <time dateTime={date}>{format(parseISO(date), 'MMM d')}</time>
          {!task.completedAt && task.snoozedUntil && date > task.dueDate ? ' · Snoozed' : ''}
        </small>
        {completer && task.completedAt ? (
          <small className="plan-task-person">
            <TaskAvatar name={completer} />
            <span>
              Completed by {completer} ·{' '}
              <CompletionTime time={task.completedAt} timezone={timezone} />
            </span>
          </small>
        ) : (
          assignee && (
            <small className="plan-task-person">
              <TaskAvatar name={assignee} />
              <span>Assigned to {assignee}</span>
            </small>
          )
        )}
        {!selecting && !task.completedAt && (
          <div className="plan-task-actions">
            <button
              type="button"
              className="icon"
              aria-label={`Snooze ${task.title} for a day`}
              disabled={busy}
              onClick={snooze}
            >
              <CalendarClock aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon plan-task-complete"
              aria-label={`Complete ${task.title}`}
              disabled={busy}
              onClick={complete}
            >
              <Check aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function TaskList(props: TaskListProps) {
  const {
    garden,
    tasks,
    areas,
    today,
    household,
    onOpenTask,
    areaFilter,
    typeFilter,
    onAreaFilter,
    onTypeFilter,
  } = props;
  const profile = useProfile();
  const filters = useRef<HTMLDialogElement>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [completing, setCompleting] = useState<Task[]>([]);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const formatter = useMemo(() => {
    const options = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
    try {
      return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: garden.timezone });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' });
    }
  }, [garden.timezone]);

  const effectiveDate = (task: Task) => {
    const snoozedDay = task.snoozedUntil && dayInZone(new Date(task.snoozedUntil), formatter);
    return !task.completedAt && snoozedDay && snoozedDay > task.dueDate ? snoozedDay : task.dueDate;
  };
  const plantingById = new Map(props.plantings.map((planting) => [planting.id, planting]));
  const areaFor = (task: Task) =>
    task.areaId ?? (task.plantingId && plantingById.get(task.plantingId)?.areaId) ?? null;
  const names = new Map<string, string>(areas.map((area) => [area.id, area.name]));
  const members = new Map<string, string>(
    household?.members.map(({ id, displayName }) => [id, displayName]),
  );
  const filtered = tasks
    .filter(
      (task) =>
        !task.deletedAt &&
        !task.recurrence &&
        (!areaFilter || areaFor(task) === areaFilter) &&
        (!typeFilter || task.type === typeFilter),
    )
    .map((task) => ({ task, date: effectiveDate(task) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.task.title.localeCompare(b.task.title));
  const pending = filtered.filter(({ task }) => !task.completedAt);
  const completed = filtered
    .filter(({ task }) => task.completedAt)
    .sort((a, b) => (b.task.completedAt ?? '').localeCompare(a.task.completedAt ?? ''));
  const endOfWeek = shiftDay(today, (7 - parseISO(today).getDay()) % 7);
  const tomorrow = shiftDay(today, 1);
  const groups = [
    { name: 'Overdue', items: pending.filter(({ date }) => date < today) },
    { name: 'Today', items: pending.filter(({ date }) => date === today) },
    { name: 'Tomorrow', items: pending.filter(({ date }) => date === tomorrow) },
    {
      name: 'This week',
      items: pending.filter(({ date }) => date > tomorrow && date <= endOfWeek),
    },
    {
      name: 'Later',
      items: pending.filter(({ date }) => date > tomorrow && date > endOfWeek),
    },
  ];
  const end = shiftDay(today, 6);
  const upcoming = props.dashboard ? pending.filter(({ date }) => date > today && date <= end) : [];
  const summary = [groups[0]!, groups[1]!, { name: 'Next six days', items: upcoming }];
  const selectedTasks = pending.filter(({ task }) => selected.has(task.id)).map(({ task }) => task);

  async function save(label: string, edits: Edit[], after?: () => void) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await change(label, edits);
      after?.();
    } catch {
      setError('Could not save changes. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function finish(items: Task[], weights = new Map<string, number>(), photos?: HarvestPhotos) {
    const edits = completionEdits(
      items,
      today,
      areaFor,
      household?.userId ?? null,
      weights,
      photos,
    );
    void save(
      items.length === 1 ? 'Task completed' : `${items.length} tasks completed`,
      edits,
      () => {
        setCompleting([]);
        clearSelection();
      },
    );
  }

  function complete(items: Task[]) {
    if (!items.length || saving.current) return;
    if (items.some((task) => task.type === 'harvest')) {
      setError('');
      setCompleting(items);
    } else finish(items);
  }

  function snooze(task: Task) {
    const date = effectiveDate(task);
    const day = shiftDay(date > today ? date : today, 1);
    const snoozedUntil = startOfGardenDay(day, formatter);
    void save('Task snoozed for a day', [{ table: 'tasks', id: task.id, patch: { snoozedUntil } }]);
  }

  function clearSelection() {
    setSelected(new Set());
    setSelecting(false);
  }

  function toggle(task: Task) {
    setSelecting(true);
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(task.id)) next.delete(task.id);
      else next.add(task.id);
      return next;
    });
  }

  function renderRow({ task, date }: { task: Task; date: string }) {
    const areaId = areaFor(task);
    const row = task.plantingId ? plantingById.get(task.plantingId) : undefined;
    const crop = row && props.plants.get(row.plantId);
    return (
      <TaskRow
        key={task.id}
        task={task}
        date={date}
        area={areaId ? names.get(areaId) : undefined}
        plant={row?.plantId}
        assignee={task.assigneeUserId ? members.get(task.assigneeUserId) : undefined}
        completer={task.completedByUserId ? members.get(task.completedByUserId) : undefined}
        timezone={garden.timezone}
        guidance={
          row && crop && task.source === 'generated'
            ? taskWindow(task.type, row, crop, props.garden)
            : ''
        }
        selecting={selecting}
        selected={selected.has(task.id)}
        busy={busy}
        open={() => onOpenTask(task.id)}
        select={() => toggle(task)}
        complete={() => complete([task])}
        snooze={() => snooze(task)}
      />
    );
  }

  return (
    <section className="plan-task-list" aria-label="Task list">
      {props.dashboard ? (
        <div className="bar">
          <h2>Garden tasks</h2>
          <button onClick={props.dashboard}>All tasks</button>
        </div>
      ) : (
        <>
          <div className="plan-task-toolbar">
            <div className="row">
              {areaFilter && (
                <button
                  onClick={() => {
                    onAreaFilter('');
                    clearSelection();
                  }}
                  aria-label={`Clear area filter: ${names.get(areaFilter)}`}
                >
                  {names.get(areaFilter)} <X aria-hidden="true" />
                </button>
              )}
              {typeFilter && (
                <button
                  onClick={() => {
                    onTypeFilter('');
                    clearSelection();
                  }}
                  aria-label={`Clear type filter: ${taskTypeLabels[typeFilter]}`}
                >
                  {taskTypeLabels[typeFilter]} <X aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => filters.current?.showModal()}
            >
              <SlidersHorizontal aria-hidden="true" /> Filters
            </button>
          </div>
          <dialog className="history-sheet" aria-label="Task filters and selection" ref={filters}>
            <div className="bar">
              <h2>Task filters</h2>
              <button type="button" onClick={() => filters.current?.close()}>
                Close
              </button>
            </div>
            <label>
              Filter by area
              <select
                value={areaFilter}
                onChange={(event) => {
                  onAreaFilter?.(event.target.value);
                  clearSelection();
                }}
              >
                <option value="">All areas</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Filter by type
              <select
                value={typeFilter ?? ''}
                onChange={(event) => {
                  onTypeFilter?.(event.target.value);
                  clearSelection();
                }}
              >
                <option value="">All types</option>
                {Object.entries(taskTypeLabels).map(([type, label]) => (
                  <option key={type} value={type}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {pending.length > 0 && !selecting && (
              <button
                type="button"
                onClick={() => {
                  setSelecting(true);
                  filters.current?.close();
                }}
              >
                <ListChecks aria-hidden="true" /> Select tasks
              </button>
            )}
          </dialog>
        </>
      )}
      {selecting && (
        <div className="bar plan-task-select-bar">
          <button type="button" disabled={busy} onClick={clearSelection}>
            Cancel selection
          </button>
          <button
            type="button"
            className="primary"
            aria-label="Complete selected"
            disabled={busy || !selectedTasks.length}
            onClick={() => complete(selectedTasks)}
          >
            Complete selected ({selectedTasks.length})
          </button>
        </div>
      )}
      {error && !completing.length && <p role="alert">{error}</p>}
      {props.dashboard && !pending.some((item) => item.date <= today) && (
        <p className="muted">Nothing overdue or due today.</p>
      )}
      {!props.dashboard && !pending.length && (
        <div className="plan-task-empty">
          <CircleCheck aria-hidden="true" />
          <p>
            {areaFilter || typeFilter
              ? 'No open tasks match these filters.'
              : 'You’re all caught up.'}
          </p>
        </div>
      )}
      {(props.dashboard ? summary : groups)
        .filter(({ items }) => items.length > 0)
        .map(({ name, items }) => (
          <section key={name} aria-label={name} className="plan-task-group">
            <h3>
              {name} <span aria-label={`${items.length} tasks`}>{items.length}</span>
            </h3>
            <ul>{(props.dashboard ? items.slice(0, 3) : items).map(renderRow)}</ul>
            {props.dashboard && items.length > 3 && (
              <button onClick={props.dashboard}>
                View {items.length - 3} more · {name}
              </button>
            )}
          </section>
        ))}
      {!props.dashboard && completed.length > 0 && (
        <details className="plan-task-group plan-task-done">
          <summary>
            Completed <span>{completed.length}</span>
          </summary>
          <ul>{completed.map(renderRow)}</ul>
        </details>
      )}
      {completing.length > 0 && (
        <HarvestSheet
          tasks={completing.filter((task) => task.type === 'harvest')}
          metric={profile?.units !== 'imperial'}
          busy={busy}
          error={error}
          close={() => {
            setCompleting([]);
            setError('');
          }}
          save={(weights, photos) => finish(completing, weights, photos)}
        />
      )}
    </section>
  );
}
