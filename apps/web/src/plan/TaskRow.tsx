import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { CalendarClock, Check, ClipboardList } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { type Task } from '@sproutscout/shared';
import { PlantArt } from '../PlantArt.js';
import { taskTypeLabels } from './TaskAddSheet.js';
import { CompletionTime, TaskAvatar } from './TaskPeople.js';

export function TaskRow({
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
