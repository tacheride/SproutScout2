import { db, type SyncedRows } from './database.js';
import { mutate } from './mutate.js';

type Target = 'areas' | 'plantings';
export type Edit = {
  [K in Target]: {
    table: K;
    id: string;
    patch: Partial<Omit<SyncedRows[K], 'id' | 'createdAt' | 'updatedAt'>>;
  };
}[Target];

// Capture only edited fields. A new row is undone by tombstoning the same id.
export async function applyEdits(edits: Edit[]) {
  return db.transaction('rw', [db.areas, db.plantings, db.device_state, db.outbox], async () => {
    const inverse: Edit[] = [];
    for (const edit of edits) {
      const prior = await db.syncedTable(edit.table).get(edit.id);
      const patch = prior
        ? Object.fromEntries(Object.keys(edit.patch).map((key) => [key, Reflect.get(prior, key)]))
        : { deletedAt: new Date().toISOString() };
      inverse.push({ table: edit.table, id: edit.id, patch } as Edit);
      if (edit.table === 'areas') await mutate('areas', edit.id, edit.patch);
      else await mutate('plantings', edit.id, edit.patch);
    }
    return inverse.reverse();
  });
}
