import { db, type PhotoPreview, type SyncedRows } from './database.js';
import { mutate, type EditGuard } from './mutate.js';

type Target = 'areas' | 'plantings' | 'tasks' | 'journal_entries';
export type Edit = {
  [K in Target]: {
    table: K;
    guard?: EditGuard;
    previews?: Map<string, PhotoPreview>;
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
      db.photoPreviews,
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
        // Ignore unchanged form values. Hiding or restoring a record affects every field.
        const fields = Object.keys(edit.patch).filter(
          (key) =>
            key !== 'updatedAt' &&
            key !== 'createdAt' &&
            key !== 'id' &&
            (!prior ||
              JSON.stringify(Reflect.get(prior, key) ?? null) !==
                JSON.stringify(Reflect.get(parsed, key) ?? null)),
        );
        if (prior && !fields.length) continue;
        const patch = prior
          ? Object.fromEntries(fields.map((key) => [key, Reflect.get(prior, key) ?? null]))
          : { deletedAt: new Date().toISOString() };
        const wholeRow = !prior || fields.includes('deletedAt');
        const values = wholeRow
          ? { ...parsed }
          : Object.fromEntries(
              ['deletedAt', ...fields].map((key) => [key, Reflect.get(parsed, key)]),
            );
        const undo = { table: edit.table, id: edit.id, patch, guard: { wholeRow, values } } as Edit;
        // Blobs stay out of sync patches. Keep removed files only in session history for undo.
        if ('photoIds' in parsed) {
          const before = prior && 'photoIds' in prior && !prior.deletedAt ? prior.photoIds : [];
          const after = parsed.deletedAt ? [] : parsed.photoIds;
          for (const id of before) {
            if (after.includes(id)) continue;
            const preview = await db.photoPreviews.get(id);
            if (preview) {
              (undo.previews ??= new Map()).set(id, preview);
              await db.photoPreviews.delete(id);
            }
            const blob = await db.localPhotos.get(id);
            if (blob) {
              (undo.localPhotos ??= new Map()).set(id, blob);
              // An earlier offline edit may still need these bytes on its way to the server.
              if (await db.device_state.get('syncBinding')) await db.pendingPhotos.put(blob, id);
              await db.localPhotos.delete(id);
            }
          }
          for (const id of after) {
            const preview = edit.previews?.get(id);
            if (preview) await db.photoPreviews.put(preview, id);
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
