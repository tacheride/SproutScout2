import { useState, useEffect, useRef } from 'react';
import type { Garden } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { change as commit } from './history.js';
import { scheduleBatch, scheduleFields, type PlantingEdit } from './scheduleBatch.js';
type Review = { lines: string[]; resolve: (accepted: boolean) => void };
function Preview({ review, finish }: { review: Review; finish: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="history-sheet schedule-dialog"
      aria-label="Review schedule changes"
      ref={ref}
      onCancel={() => finish(false)}
    >
      <h2>Review schedule changes</h2>
      <ul>
        {review.lines.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      <small>Completed and individually edited tasks stay unchanged.</small>
      <div className="row">
        <button onClick={() => finish(false)}>Cancel</button>
        <button className="primary" onClick={() => finish(true)}>
          Apply changes
        </button>
      </div>
    </dialog>
  );
}
export function useSchedule(garden: Garden, plants: Map<string, CatalogPlant>) {
  const [review, setReview] = useState<Review | null>(null);
  function confirm(lines: string[]) {
    return new Promise<boolean>((resolve) => setReview({ lines, resolve }));
  }
  async function change(label: string, edits: PlantingEdit[]) {
    let revision: string | null = null;
    if (edits.some((e) => !e.patch.plantId && scheduleFields.some((key) => key in e.patch))) {
      const preview = await scheduleBatch(garden, plants, edits);
      revision = preview.revision;
      if (revision && !(await confirm(preview.lines))) return;
    }
    await commit(label, async () => {
      const next = await scheduleBatch(garden, plants, edits);
      if (revision !== next.revision) throw Error('The schedule changed. Review it again.');
      return next.changes;
    });
  }
  return {
    change,
    confirm,
    dialog: review ? (
      <Preview
        review={review}
        finish={(accepted) => {
          setReview(null);
          review.resolve(accepted);
        }}
      />
    ) : null,
  };
}
