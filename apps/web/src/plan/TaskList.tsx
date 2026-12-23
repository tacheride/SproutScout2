import { calendarWeek, scheduledTasks } from '@sproutscout/core';
import { taskWindow, shiftDay } from '../garden/dates.js';
import { useRef } from 'react';
import { CircleCheck, ListChecks, SlidersHorizontal, X } from 'lucide-react';
import { HarvestSheet } from './Completion.js';
import { useProfile } from '@sproutscout/local-db';
import { type Area, type Garden, type Planting, type Task } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { taskTypeLabels } from './TaskAddSheet.js';
import { type TaskHousehold } from './TaskPeople.js';
import './task-list.css';
import { TaskRow } from './TaskRow.js';
import { useTaskActions } from './useTaskActions.js';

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
  const plantingById = new Map(props.plantings.map((planting) => [planting.id, planting]));
  const areaFor = (task: Task) =>
    task.areaId ?? (task.plantingId && plantingById.get(task.plantingId)?.areaId) ?? null;
  const {
    selecting,
    startSelection,
    selected,
    completing,
    busy,
    error,
    complete,
    toggle,
    snooze,
    clearSelection,
    finish,
    cancelCompletion,
  } = useTaskActions(garden.timezone, today, household, areaFor);
  const names = new Map<string, string>(areas.map((area) => [area.id, area.name]));
  const members = new Map<string, string>(
    household?.members.map(({ id, displayName }) => [id, displayName]),
  );
  const filtered = scheduledTasks(
    tasks,
    garden.timezone,
    today,
    props.dashboard ? household?.userId : undefined,
  ).filter(
    ({ task }) =>
      (!areaFilter || areaFor(task) === areaFilter) && (!typeFilter || task.type === typeFilter),
  );
  const pending = filtered.filter(({ status }) => status !== 'completed');
  const completed = filtered
    .filter(({ status }) => status === 'completed')
    .sort((a, b) => (b.task.completedAt ?? '').localeCompare(a.task.completedAt ?? ''));
  const endOfWeek = calendarWeek(today).end;
  const tomorrow = shiftDay(today, 1);
  const groups = [
    { name: 'Overdue', items: pending.filter(({ status }) => status === 'overdue') },
    { name: 'Today', items: pending.filter(({ status }) => status === 'today') },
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
                  startSelection();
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
          close={cancelCompletion}
          save={(weights, photos) => finish(completing, weights, photos)}
        />
      )}
    </section>
  );
}
