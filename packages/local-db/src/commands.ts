import { db, type SyncedRows } from './database.js';
import { mutate } from './mutate.js';

type Target = 'areas' | 'plantings' | 'tasks' | 'journal_entries';
export type Edit = {
  [K in Target]: {
    table: K;
    id: string;
    patch: Partial<Omit<SyncedRows[K], 'id' | 'createdAt' | 'updatedAt'>>;
  };
}[Target];

// Capture only edited fields. A new row is undone by tombstoning the same id.
export type Batch = Edit[] | (() => Promise<Edit[]>);
export async function applyEdits(batch: Batch) {
  return db.transaction(
    'rw',
    [db.areas, db.plantings, db.tasks, db.journal_entries, db.device_state, db.outbox],
    async () => {
      const edits = typeof batch === 'function' ? await batch() : batch;
      if (!edits.length) return [];
      const changes = await mutate(edits);
      const inverse: Edit[] = [];
      for (const [index, edit] of edits.entries()) {
        const { prior } = changes[index]!;
        const patch = prior
          ? Object.fromEntries(
              Object.keys(edit.patch).map((key) => [key, Reflect.get(prior, key) ?? null]),
            )
          : { deletedAt: new Date().toISOString() };
        inverse.push({ table: edit.table, id: edit.id, patch } as Edit);
      }
      return inverse.reverse();
    },
  );
}
