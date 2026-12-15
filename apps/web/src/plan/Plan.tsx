import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CalendarDays, ListChecks, Download } from 'lucide-react';
import {
  calendarDayDifference,
  buildCalendarItems,
  buildICalendar,
  calendarToday,
  shiftCalendarDay,
} from '@sproutscout/core';
import { db, useSyncedRows } from '@sproutscout/local-db';
import { isoDateSchema, type Garden, type Task, type Planting } from '@sproutscout/shared';
import { useBed } from '../garden/useBed.js';
import { change, HistoryTools } from '../garden/history.js';
import { useSchedule } from '../garden/Schedule.js';
import { setGardenDate } from '../garden/Timeline.js';
import { taskTypeLabels } from './TaskAddSheet.js';
import TaskList from './TaskList.js';
import Calendar from './Calendar.js';
import './plan.css';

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
  const [calendar, showCalendar] = useState(false);
  const [taskId, open] = useState<string | null>(null);
  const [today, setToday] = useState(() => calendarToday(garden.timezone));
  useEffect(() => {
    const refresh = () => setToday(calendarToday(garden.timezone));
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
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
  const active = tasks.find((t) => t.id === taskId);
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
  const common = { garden, areas, plantings, tasks, plants, today, onOpenTask: open };
  return (
    <section className="studio plan">
      {!calendar && (
        <>
          <div className="bar">
            <div>
              <p className="eyebrow">{garden.name}</p>
              <h1>Garden plan</h1>
            </div>
            <HistoryTools />
          </div>
          <div className="plan-tabs">
            <button aria-pressed={!calendar} onClick={() => showCalendar(false)}>
              <ListChecks />
              Tasks
            </button>
            <button aria-pressed={calendar} onClick={() => showCalendar(true)}>
              <CalendarDays />
              Calendar
            </button>
            <button aria-label="Export calendar" title="Download iCalendar" onClick={download}>
              <Download />
            </button>
          </div>
        </>
      )}
      {scheduleError && <p role="alert">Could not refresh missing tasks. Reload to retry.</p>}
      {error && <p role="alert">{error}</p>}
      {calendar ? (
        <Calendar
          onTasks={() => showCalendar(false)}
          onExport={download}
          {...common}
          onOpenPlanting={openPlanting}
          onReschedule={reschedule}
        />
      ) : (
        <TaskList {...common} />
      )}
      {active && (
        <TaskDetails
          key={active.id}
          task={active}
          area={areas.find((a) => a.id === active.areaId)?.name}
          planting={plantings.find((p) => p.id === active.plantingId)}
          timezone={garden.timezone}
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
  task,
  close,
  reschedule,
  openPlanting,
}: {
  task: Task;
  area: string | undefined;
  planting: Planting | undefined;
  timezone: string;
  close: () => void;
  reschedule: (date: string) => void;
  openPlanting: (id: string) => void;
}) {
  const [date, setDate] = useState<string>(task.dueDate);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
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
              : 'Garden task'}{' '}
          · Due {task.dueDate}
        </span>
        {!task.completedAt && task.snoozedUntil && (
          <span>Snoozed until {calendarToday(timezone, new Date(task.snoozedUntil))}</span>
        )}
      </div>
      {task.notes && <p>{task.notes}</p>}
      {task.plantingId && (
        <button onClick={() => openPlanting(task.plantingId!)}>Open planting</button>
      )}
      {task.completedAt ? (
        <p>Completed · {calendarToday(timezone, new Date(task.completedAt))}</p>
      ) : (
        <>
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
