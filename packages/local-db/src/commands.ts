import { db, type SyncedRows } from './database.js';
import { mutate } from './mutate.js';

type Target = 'areas' | 'plantings' | 'tasks' | 'journal_entries';
export type Edit = {
  [K in Target]: {
    table: K;
    localPhotos?: Map<string, ArrayBuffer>;
    id: string;
    patch: Partial<Omit<SyncedRows[K], 'id' | 'createdAt' | 'updatedAt'>>;
  };
}[Target];

// Capture only edited fields. A new row is undone by tombstoning the same id.
export type Batch = Edit[] | (() => Promise<Edit[]>);
export async function applyEdits(batch: Batch) {
  return db.transaction(
    'rw',
    [
      db.areas,
      db.plantings,
      db.tasks,
      db.journal_entries,
      db.localPhotos,
      db.pendingPhotos,
      db.device_state,
      db.outbox,
    ],
    async () => {
      const edits = typeof batch === 'function' ? await batch() : batch;
      if (!edits.length) return [];
      const changes = await mutate(edits);
      const inverse: Edit[] = [];
      for (const [index, edit] of edits.entries()) {
        const { prior, parsed } = changes[index]!;
        const patch = prior
          ? Object.fromEntries(
              Object.keys(edit.patch).map((key) => [key, Reflect.get(prior, key) ?? null]),
            )
          : { deletedAt: new Date().toISOString() };
        const undo = { table: edit.table, id: edit.id, patch } as Edit;
        // Blobs stay out of sync patches. Keep removed files only in session history for undo.
        if ('photoIds' in parsed) {
          const before = prior && 'photoIds' in prior && !prior.deletedAt ? prior.photoIds : [];
          const after = parsed.deletedAt ? [] : parsed.photoIds;
          for (const id of before) {
            if (after.includes(id)) continue;
            const blob = await db.localPhotos.get(id);
            if (blob) {
              (undo.localPhotos ??= new Map()).set(id, blob);
              // An earlier offline edit may still need these bytes on its way to the server.
              if (await db.device_state.get('syncBinding')) await db.pendingPhotos.put(blob, id);
              await db.localPhotos.delete(id);
            }
          }
          for (const id of after) {
            const blob = edit.localPhotos?.get(id);
            if (blob) await db.localPhotos.put(blob, id);
          }
        }
        inverse.push(undo);
      }
      return inverse.reverse();
    },
  );
}
