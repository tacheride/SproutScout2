import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { parseRecurrence, recurringTaskInstances } from '@sproutscout/core';
import { materializeRecurringTasks, newId } from '@sproutscout/local-db';
import {
  isoDateSchema,
  taskTypeSchema,
  type Area,
  type Garden,
  type Planting,
} from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { change } from '../garden/history.js';
import { AssigneeField, type TaskHousehold } from './TaskPeople.js';

const weekdays = [
  ['MO', 'Mon', 'Monday'],
  ['TU', 'Tue', 'Tuesday'],
  ['WE', 'Wed', 'Wednesday'],
  ['TH', 'Thu', 'Thursday'],
  ['FR', 'Fri', 'Friday'],
  ['SA', 'Sat', 'Saturday'],
  ['SU', 'Sun', 'Sunday'],
] as const;

export const taskTypeLabels = {
  seed_start: 'Seed start',
  harden_off: 'Harden off',
  plant: 'Plant',
  water: 'Water',
  fertilize: 'Fertilize',
  prune: 'Prune',
  harvest: 'Harvest',
  clear: 'Clear',
  inspect: 'Inspect',
  bed_prep: 'Bed prep',
  frost_protect: 'Frost protect',
  other: 'Other',
};

export default function TaskAddSheet({
  garden,
  areas,
  plantings,
  plants,
  today,
  household,
  onClose,
}: {
  garden: Garden;
  areas: Area[];
  plantings: Planting[];
  plants: Map<string, CatalogPlant>;
  today: string;
  household: TaskHousehold;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [repeat, setRepeat] = useState('');
  const [areaId, setAreaId] = useState('');
  const [plantingId, setPlantingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedTemplate, setSavedTemplate] = useState(false);
  const [error, setError] = useState('');
  const availablePlantings = plantings.filter(
    (planting) =>
      !planting.deletedAt &&
      planting.status !== 'removed' &&
      (!areaId || planting.areaId === areaId),
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Add task"
      className="plan-task-sheet"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={onClose}
    >
      <div className="bar">
        <h2>Add task</h2>
        <button
          type="button"
          className="icon"
          aria-label="Close add task"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const title = String(data.get('title') ?? '').trim();
          const dueDate = isoDateSchema.safeParse(data.get('dueDate'));
          const type = taskTypeSchema.safeParse(data.get('type'));
          const assignee = household?.members.find(({ id }) => id === data.get('assignee'));
          const byDay = weekdays
            .filter(([code]) => data.getAll('weekday').includes(code))
            .map(([code]) => code);
          const rules: Record<string, string> = {
            daily: 'FREQ=DAILY',
            interval: `FREQ=DAILY;INTERVAL=${Number(data.get('interval'))}`,
            weekly: `FREQ=WEEKLY;BYDAY=${byDay.join(',')}`,
            monthly: 'FREQ=MONTHLY',
          };
          const recurrence = rules[repeat] ?? null;
          if (!savedTemplate && (!title || !dueDate.success || !type.success)) {
            setError('Enter a title, task type and valid due date.');
            return;
          }
          if (!savedTemplate && repeat === 'weekly' && !byDay.length) {
            setError('Choose at least one day of the week.');
            return;
          }
          if (!savedTemplate && recurrence && !parseRecurrence(recurrence)) {
            setError('Enter a positive whole number of days.');
            return;
          }
          setBusy(true);
          setError('');
          let templateSaved = savedTemplate;
          const now = new Date();
          try {
            if (!savedTemplate && dueDate.success && type.success) {
              const planting = availablePlantings.find((candidate) => candidate.id === plantingId);
              const area = areas.find((candidate) => candidate.id === (planting?.areaId ?? areaId));
              const id = newId();
              const patch = {
                gardenId: garden.id,
                areaId: area?.id ?? null,
                plantingId: planting?.id ?? null,
                type: type.data,
                title,
                dueDate: dueDate.data,
                notes: null,
                completedAt: null,
                completedByUserId: null,
                snoozedUntil: null,
                source: 'manual' as const,
                ruleKey: null,
                userEdited: false,
                recurrence,
                assigneeUserId: assignee?.id ?? null,
                deletedAt: null,
              };
              // Save the visible instances with the template so one undo restores the prior list.
              const instances = recurringTaskInstances({ id, ...patch }, garden.timezone, now);
              await change(recurrence ? 'Repeating task added' : 'Task added', [
                { table: 'tasks', id, patch },
                ...instances.map(({ id: instanceId, ...fields }) => ({
                  table: 'tasks' as const,
                  id: instanceId,
                  patch: fields,
                })),
              ]);
              if (recurrence) {
                templateSaved = true;
                setSavedTemplate(true);
              }
            }
            if (repeat) await materializeRecurringTasks(now);
            dialog.current?.close();
          } catch {
            setError(
              templateSaved
                ? 'The schedule was saved. Retry to generate the upcoming tasks.'
                : 'Could not save this task. Try again.',
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset className="plan-task-sheet-fields" disabled={busy || savedTemplate}>
          <label>
            Title
            <input name="title" required placeholder="e.g. Water the tomatoes" />
          </label>
          <div className="pair">
            <label>
              Task type
              <select name="type" defaultValue="other">
                {taskTypeSchema.options.map((type) => (
                  <option key={type} value={type}>
                    {taskTypeLabels[type]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Due date
              <input type="date" name="dueDate" defaultValue={today} required />
            </label>
          </div>
          <div className="pair">
            <label>
              Area
              <select
                value={areaId}
                onChange={(event) => {
                  setAreaId(event.target.value);
                  setPlantingId('');
                }}
              >
                <option value="">No area</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Planting
              <select
                value={plantingId}
                onChange={(event) => {
                  const planting = availablePlantings.find(
                    (item) => item.id === event.target.value,
                  );
                  setPlantingId(event.target.value);
                  if (planting) setAreaId(planting.areaId);
                }}
              >
                <option value="">No planting</option>
                {availablePlantings.map((planting) => (
                  <option key={planting.id} value={planting.id}>
                    {planting.label || plants.get(planting.plantId)?.commonName || planting.plantId}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {household && <AssigneeField members={household.members} />}
          <label>
            Repeat
            <select
              value={repeat}
              onChange={(event) => {
                setRepeat(event.target.value);
                setError('');
              }}
            >
              <option value="">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="interval">Every N days</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
          {repeat === 'interval' && (
            <label>
              Days between tasks
              <input type="number" name="interval" defaultValue={2} min={1} step={1} required />
            </label>
          )}
          {repeat === 'weekly' && (
            <fieldset className="plan-task-weekdays">
              <legend>Repeat on</legend>
              <div>
                {weekdays.map(([code, short, label]) => (
                  <label key={code}>
                    <input type="checkbox" name="weekday" value={code} aria-label={label} />
                    <span aria-hidden="true">{short}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {savedTemplate ? 'Retry' : 'Save task'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
