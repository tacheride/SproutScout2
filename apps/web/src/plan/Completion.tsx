import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { newId, type Edit } from '@sproutscout/local-db';
import { isoDateSchema, type Task } from '@sproutscout/shared';
import './task-list.css';
export function completionEdits(
  items: Task[],
  today: string,
  areaFor: (t: Task) => Task['areaId'],
  weights = new Map<string, number>(),
) {
  const now = new Date().toISOString();
  const edits: Edit[] = items.map((task) => ({
    table: 'tasks',
    id: task.id,
    patch: { completedAt: now, snoozedUntil: null },
  }));
  for (const task of items) {
    if (task.type !== 'harvest') continue;
    edits.push({
      table: 'journal_entries',
      id: newId(),
      patch: {
        gardenId: task.gardenId,
        areaId: areaFor(task),
        plantingId: task.plantingId,
        date: isoDateSchema.parse(today),
        text: task.title,
        harvestWeightG: weights.get(task.id) ?? null,
        photoIds: [],
        deletedAt: null,
      },
    });
  }

  return edits;
}
export function HarvestSheet({
  tasks,
  metric,
  busy,
  error,
  close,
  save,
}: {
  tasks: Task[];
  metric: boolean;
  busy: boolean;
  error: string;
  close: () => void;
  save: (weights: Map<string, number>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const weightLabel = `Harvest weight (${metric ? 'g' : 'oz'})`;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Complete harvest"
      className="plan-task-sheet"
      onClose={close}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <div className="bar">
        <h2>Complete harvest</h2>
        <button
          type="button"
          className="icon"
          aria-label="Close harvest"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const weights = new Map<string, number>();
          for (const task of tasks) {
            const value = String(data.get(task.id) ?? '');
            if (value) weights.set(task.id, Number(value) * (metric ? 1 : 28.349523125));
          }
          save(weights);
        }}
      >
        {tasks.map((task) => (
          <label key={task.id}>
            <strong>{task.title}</strong>
            <span>{weightLabel}</span>
            <input
              aria-label={tasks.length === 1 ? weightLabel : `${weightLabel} for ${task.title}`}
              name={task.id}
              type="number"
              min={0}
              step="any"
              placeholder="Optional"
            />
          </label>
        ))}
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            Complete harvest
          </button>
        </div>
      </form>
    </dialog>
  );
}
