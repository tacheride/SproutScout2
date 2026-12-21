import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { stableRecordId } from '@sproutscout/core/recurrence';
import { type Edit } from '@sproutscout/local-db';
import { isoDateSchema, type Task } from '@sproutscout/shared';
import './task-list.css';
import {
  WeightFields,
  PhotoPicker,
  preparePhotos,
  readWeight,
  type Photos,
} from '../journal/HarvestFields.js';
export type HarvestPhotos = Map<string, Awaited<ReturnType<typeof preparePhotos>>>;
export function completionEdits(
  items: Task[],
  today: string,
  areaFor: (t: Task) => Task['areaId'],
  completedByUserId: Task['completedByUserId'],
  weights = new Map<string, number>(),
  photos: HarvestPhotos = new Map(),
) {
  const now = new Date().toISOString();
  const edits: Edit[] = items.map((task) => ({
    table: 'tasks',
    id: task.id,
    patch: { completedAt: now, completedByUserId, snoozedUntil: null },
  }));
  for (const task of items) {
    if (task.type !== 'harvest') continue;
    edits.push({
      table: 'journal_entries',
      id: stableRecordId('harvest:' + task.id),
      localPhotos: photos.get(task.id) ?? new Map(),
      patch: {
        harvestTaskId: task.id,
        gardenId: task.gardenId,
        areaId: areaFor(task),
        plantingId: task.plantingId,
        date: isoDateSchema.parse(today),
        text: task.title,
        harvestWeightG: weights.get(task.id) ?? null,
        photoIds: Array.from(photos.get(task.id)?.keys() ?? []),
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
  save: (weights: Map<string, number>, photos: HarvestPhotos) => void;
}) {
  const [processing, setProcessing] = useState(false);
  const [photoError, setPhotoError] = useState('');
  busy = busy || processing;
  const dialog = useRef<HTMLDialogElement>(null);
  const [photos, setPhotos] = useState(new Map<string, Photos>());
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
            const value = readWeight(data, task.id, metric);
            if (value !== null) weights.set(task.id, value);
          }
          setProcessing(true);
          setPhotoError('');
          void (async () => {
            try {
              const files: HarvestPhotos = new Map();
              for (const [id, items] of photos) files.set(id, await preparePhotos(items));
              save(weights, files);
            } catch {
              setPhotoError('Could not read the photo. Choose another image.');
            } finally {
              setProcessing(false);
            }
          })();
        }}
      >
        {tasks.map((task) => (
          <div className="plan-task-sheet-fields" key={task.id}>
            <strong>{task.title}</strong>
            <WeightFields
              metric={metric}
              name={task.id}
              suffix={tasks.length === 1 ? '' : ' for ' + task.title}
            />
            <PhotoPicker
              photos={photos.get(task.id) ?? new Map()}
              update={(files) => setPhotos(new Map(photos).set(task.id, files))}
            />
          </div>
        ))}
        {(error || photoError) && <p role="alert">{photoError || error}</p>}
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
