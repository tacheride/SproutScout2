import { lazy, useEffect, useRef, useState } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { Sun, CalendarDays, Download, Ellipsis, ListChecks, Plus } from 'lucide-react';
import {
  calendarDayDifference,
  buildCalendarItems,
  buildICalendar,
  calendarToday,
  shiftCalendarDay,
} from '@sproutscout/core';
import { db, useHousehold, useSyncedRows } from '@sproutscout/local-db';
import {
  isoDateSchema,
  taskTypeSchema,
  type Garden,
  type Task,
  type Planting,
} from '@sproutscout/shared';
import { useBed } from '../garden/useBed.js';
import { change, HistoryTools, travel, useHistory } from '../garden/history.js';
import { useSchedule } from '../garden/Schedule.js';
import { setGardenDate } from '../garden/Timeline.js';
import TaskAddSheet, { taskTypeLabels } from './TaskAddSheet.js';
import TaskList from './TaskList.js';
import { AssigneeField, CompletionTime, TaskAvatar, type TaskHousehold } from './TaskPeople.js';
import Calendar, { calendarViews } from './Calendar.js';
import './plan.css';

const Today = lazy(() => import('./Today.js'));
const planRoute = getRouteApi('/plan');
const headingDate = new Intl.DateTimeFormat('en', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export default function Plan() {
  const gardens = useSyncedRows('gardens');
  const garden = gardens?.find((g) => !g.deletedAt);
  if (!gardens) return <p role="status">Loading plan…</p>;
  return garden ? (
    <GardenPlan garden={garden} />
  ) : (
    <section className="studio setup">
      <h1>Garden plan</h1>
      <p>Create a garden to start your tasks and calendar.</p>
      <Link to="/onboarding" className="primary">
        Set up my garden
      </Link>
    </section>
  );
}

function GardenPlan({ garden }: { garden: Garden }) {
  const navigate = useNavigate();
  const household = useHousehold();
  const search: Record<string, unknown> = planRoute.useSearch();
  const dashboard = search.panel === 'today';
  const calendar = search.panel === 'calendar';
  const view = calendarViews.find((name) => name === search.view) ?? 'Season';
  const tools = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [today, setToday] = useState(() => calendarToday(garden.timezone));
  const notice = useHistory((history) => history.notice);
  const historyError = useHistory((history) => history.error);
  function updateSearch(fields: Record<string, string | undefined>) {
    void navigate({
      to: '/plan',
      search: (previous: Record<string, unknown>) => ({ ...previous, ...fields }),
      resetScroll: false,
    });
  }
  function open(id: string | null) {
    if (typeof search.task === 'string') {
      void navigate({
        to: '/plan',
        search: (previous: Record<string, unknown>) => ({ ...previous, task: undefined }),
        replace: true,
        resetScroll: false,
      });
    }
    setTaskId(id);
  }
  useEffect(() => {
    const refresh = () => setToday(calendarToday(garden.timezone));
    refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [garden.timezone]);
  const {
    lookup: plants,
    loading,
    failed,
    retry,
    rows,
    scheduleError,
  } = useBed(undefined, today, garden);
  const areaRows = useSyncedRows('areas'),
    taskRows = useSyncedRows('tasks');
  const areas = (areaRows ?? []).filter((a) => !a.deletedAt && a.gardenId === garden.id);
  const ids = new Set<string>(areas.map((a) => a.id));
  const plantings = (rows ?? []).filter((p) => !p.deletedAt && ids.has(p.areaId));
  const tasks = (taskRows ?? []).filter(
    (t) =>
      !t.deletedAt && !t.recurrence && t.gardenId === garden.id && (!t.areaId || ids.has(t.areaId)),
  );
  const active = tasks.find((t) => t.id === (taskId ?? search.task));
  const schedule = useSchedule(garden, plants);
  const [error, setError] = useState('');
  function openPlanting(id: string) {
    const p = plantings.find((p) => p.id === id);
    if (!p) return;
    setGardenDate(p.transplantDate ?? p.sowDate ?? today);
    void navigate({ to: '/garden/area/$id', params: { id: p.areaId }, search: { planting: p.id } });
  }
  async function reschedule(
    kind: 'task' | 'planting',
    id: string,
    value: string,
    field?: keyof Planting,
    shiftAll = false,
  ) {
    setError('');
    try {
      const date = isoDateSchema.parse(value);
      if (kind === 'planting') {
        if (!field) return;
        const row = plantings.find((p) => p.id === id);
        if (!row || !row[field]) return;
        if (
          Object.values(areas.find((a) => a.id === row.areaId)?.blocks?.seasons ?? {}).some(
            (slots) => slots.some((slot) => slot?.plantingIds.includes(row.id)),
          )
        ) {
          setError('Open Garden Blocks in this bed to change the full crop sequence.');
          return;
        }
        const patch: Partial<Planting> = { [field]: date };
        if (shiftAll) {
          const delta = calendarDayDifference(String(row[field]), date);
          for (const key of [
            'sowIndoorDate',
            'sowDate',
            'transplantDate',
            'harvestStart',
            'harvestEnd',
            'removeDate',
          ] as const) {
            const old = row[key];
            if (old) patch[key] = isoDateSchema.parse(shiftCalendarDay(old, delta));
          }
        }
        await schedule.change('Planting rescheduled', [{ table: 'plantings', id, patch }]);
        return;
      }
      const task = tasks.find((t) => t.id === id);
      if (!task || task.completedAt) return;
      open(null);
      if (
        !(await schedule.confirm([
          'Move · ' + task.title + ' · ' + task.dueDate + ' → ' + date,
          'This task will keep its new date when the planting changes.',
        ]))
      )
        return;
      await change('Task rescheduled', async () => {
        const latest = await db.tasks.get(id);
        if (
          !latest ||
          latest.updatedAt !== task.updatedAt ||
          latest.completedAt ||
          latest.deletedAt
        )
          throw Error('Task changed');
        return [
          { table: 'tasks', id, patch: { dueDate: date, snoozedUntil: null, userEdited: true } },
        ];
      });
    } catch {
      setError('Could not reschedule. Check the latest dates and try again.');
    }
  }
  function download() {
    const plantNames = new Map([...plants].map(([slug, p]) => [slug, p.commonName]));
    const text = buildICalendar(buildCalendarItems({ garden, plantings, tasks, plantNames }));
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sproutscout.ics';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (failed)
    return (
      <section className="studio">
        <p role="alert">Could not load plant details.</p>
        <button onClick={retry}>Retry</button>
      </section>
    );
  if (loading || !areaRows || !taskRows) return <p role="status">Loading plan…</p>;
  const common = { garden, areas, plantings, tasks, plants, today, household, onOpenTask: open };
  return (
    <section className="studio plan">
      <header className="plan-heading">
        <div>
          <h1>Garden plan</h1>
          <p>
            {garden.name} · <time dateTime={today}>{headingDate.format(Date.parse(today))}</time>
          </p>
        </div>
        <div className="plan-heading-actions">
          {!calendar && (
            <button type="button" className="primary" onClick={() => setAdding(true)}>
              <Plus aria-hidden="true" /> Add task
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label={calendar ? 'Calendar views and tools' : 'Plan tools'}
            title={calendar ? 'Calendar views and tools' : 'Plan tools'}
            aria-haspopup="dialog"
            onClick={() => tools.current?.showModal()}
          >
            <Ellipsis aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="plan-tabs" role="group" aria-label="Plan view">
        <button
          aria-pressed={dashboard}
          onClick={() => !dashboard && updateSearch({ panel: 'today' })}
        >
          <Sun aria-hidden="true" />
          Today
        </button>
        <button
          aria-pressed={!calendar && !dashboard}
          onClick={() => (calendar || dashboard) && updateSearch({ panel: undefined })}
        >
          <ListChecks aria-hidden="true" />
          Tasks
        </button>
        <button
          aria-pressed={calendar}
          onClick={() => !calendar && updateSearch({ panel: 'calendar' })}
        >
          <CalendarDays aria-hidden="true" />
          Calendar
        </button>
      </div>
      <dialog
        className="history-sheet plan-tools-dialog"
        ref={tools}
        aria-label={calendar ? 'Calendar views and tools' : 'Plan tools'}
      >
        <div className="bar">
          <h2>{calendar ? 'Calendar view' : 'Plan tools'}</h2>
          <button onClick={() => tools.current?.close()}>Close</button>
        </div>
        {calendar &&
          calendarViews.map((name) => (
            <button
              key={name}
              aria-pressed={view === name}
              onClick={() => {
                if (view !== name) updateSearch({ view: name === 'Season' ? undefined : name });
                tools.current?.close();
              }}
            >
              {name}
            </button>
          ))}
        <button
          onClick={() => {
            download();
            tools.current?.close();
          }}
        >
          <Download aria-hidden="true" /> Export calendar
        </button>
        <HistoryTools />
      </dialog>
      {historyError && (
        <p className="garden-toast" role="alert">
          {historyError}
        </p>
      )}
      {notice && (
        <div className="garden-toast" role="status">
          {notice}
          <button onClick={() => void travel()}>Undo</button>
        </div>
      )}
      {scheduleError && <p role="alert">Could not refresh missing tasks. Reload to retry.</p>}
      {error && <p role="alert">{error}</p>}
      {dashboard ? (
        <Today
          {...common}
          onOpenPlanting={openPlanting}
          showTasks={() => updateSearch({ panel: undefined, area: undefined, type: undefined })}
        />
      ) : calendar ? (
        <Calendar
          {...common}
          view={view}
          date={isoDateSchema.safeParse(search.date).data ?? today}
          seasonStart={isoDateSchema.safeParse(search.seasonStart).data}
          seasonType={taskTypeSchema.safeParse(search.seasonType).data}
          onDate={(date) => updateSearch({ date })}
          onSeasonStart={(seasonStart) => updateSearch({ seasonStart })}
          onSeasonType={(seasonType) => updateSearch({ seasonType })}
          onOpenPlanting={openPlanting}
          onReschedule={reschedule}
        />
      ) : (
        <TaskList
          {...common}
          areaFilter={areas.find((area) => area.id === search.area)?.id ?? ''}
          typeFilter={taskTypeSchema.safeParse(search.type).data}
          onAreaFilter={(area) => updateSearch({ area: area || undefined })}
          onTypeFilter={(type) => updateSearch({ type: type || undefined })}
        />
      )}
      {adding && <TaskAddSheet {...common} onClose={() => setAdding(false)} />}
      {active && (
        <TaskDetails
          key={active.id}
          task={active}
          area={areas.find((a) => a.id === active.areaId)?.name}
          planting={plantings.find((p) => p.id === active.plantingId)}
          timezone={garden.timezone}
          household={household}
          close={() => open(null)}
          reschedule={(date) => void reschedule('task', active.id, date)}
          openPlanting={openPlanting}
        />
      )}
      {schedule.dialog}
    </section>
  );
}

function TaskDetails({
  area,
  planting,
  timezone,
  household,
  task,
  close,
  reschedule,
  openPlanting,
}: {
  task: Task;
  area: string | undefined;
  planting: Planting | undefined;
  timezone: string;
  household: TaskHousehold;
  close: () => void;
  reschedule: (date: string) => void;
  openPlanting: (id: string) => void;
}) {
  const [date, setDate] = useState<string>(task.dueDate);
  const [assigning, setAssigning] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const assignee = household?.members.find(({ id }) => id === task.assigneeUserId)?.displayName;
  const completer = household?.members.find(({ id }) => id === task.completedByUserId)?.displayName;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);

  async function assign(assigneeUserId: Task['assigneeUserId']) {
    if (assigning || assigneeUserId === task.assigneeUserId) return;
    setAssigning(true);
    setAssignmentError('');
    try {
      await change(assigneeUserId ? 'Task assigned' : 'Task unassigned', async () => {
        const latest = await db.tasks.get(task.id);
        if (
          !latest ||
          latest.deletedAt ||
          latest.completedAt ||
          latest.assigneeUserId !== task.assigneeUserId
        )
          throw Error('Task changed');
        return [{ table: 'tasks', id: task.id, patch: { assigneeUserId } }];
      });
    } catch {
      setAssignmentError('Could not update the assignee. Check the latest task and try again.');
    } finally {
      setAssigning(false);
    }
  }

  return (
    <dialog ref={ref} className="history-sheet" aria-label="Task details" onCancel={close}>
      <div className="bar">
        <h2>{task.title}</h2>
        <button onClick={close}>Close</button>
      </div>
      <div className="task-facts">
        <strong>
          {taskTypeLabels[task.type]} · {area || 'Garden'}
        </strong>
        {planting?.label && <span>{planting.label}</span>}
        <span>
          {task.source === 'recurring'
            ? 'Repeating task'
            : task.source === 'generated'
              ? 'Planting task'
              : task.source === 'weather'
                ? 'Frost warning'
                : 'Garden task'}{' '}
          · Due {task.dueDate}
        </span>
        {!task.completedAt && task.snoozedUntil && (
          <span>Snoozed until {calendarToday(timezone, new Date(task.snoozedUntil))}</span>
        )}
        {task.completedAt && assignee && (
          <span className="plan-task-person">
            <TaskAvatar name={assignee} />
            <span>Assigned to {assignee}</span>
          </span>
        )}
      </div>
      {task.notes && <p>{task.notes}</p>}
      {task.plantingId && (
        <button onClick={() => openPlanting(task.plantingId!)}>Open planting</button>
      )}
      {task.completedAt ? (
        <p className="plan-task-person">
          {completer && <TaskAvatar name={completer} />}
          <span>
            {completer ? `Completed by ${completer}` : 'Completed'} ·{' '}
            <CompletionTime time={task.completedAt} timezone={timezone} />
          </span>
        </p>
      ) : (
        <>
          {household && (
            <AssigneeField
              members={household.members}
              value={task.assigneeUserId}
              onChange={(id) => void assign(id)}
              disabled={assigning}
            />
          )}
          {assignmentError && <p role="alert">{assignmentError}</p>}
          <label>
            Due date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <div className="row">
            {[-7, -1, 1, 7].map((days) => (
              <button
                disabled={!isoDateSchema.safeParse(date).success}
                key={days}
                onClick={() => setDate(shiftCalendarDay(date, days))}
              >
                {days > 0 ? '+' : ''}
                {days}d
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={
              assigning ||
              !isoDateSchema.safeParse(date).success ||
              (date === task.dueDate && !task.snoozedUntil)
            }
            onClick={() => reschedule(date)}
          >
            Reschedule
          </button>
        </>
      )}
    </dialog>
  );
}
