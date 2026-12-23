import {
  opSchema,
  syncedTableSchemas,
  ulidSchema,
  type Op,
  type SyncedTable,
} from '@sproutscout/shared';
import { db, type PhotoPreview, type PullRow, type SyncedRows } from './database.js';
import { getDeviceId } from './mutate.js';
import { advanceHlc, parseHlc } from './clock.js';
import { gardenTables, checkSession, stores, updateFields, rowKey, type Binding } from './sync.js';

export type SnapshotRow = Pick<PullRow, 'table' | 'rowId' | 'data' | 'clocks'> & { seq: number };
export type PullPage = { nextCursor: number; hasMore: boolean } & (
  { rows: SnapshotRow[] } | { ops: Op[] }
);

// Stage one bounded page per transaction. The run ID isolates concurrent tabs.
// Both protocols fold repeated edits into one record with per-field clocks.
export async function stagePage(run: string, page: PullPage, after: number) {
  const values = 'rows' in page ? page.rows : page.ops;
  if (
    !Array.isArray(values) ||
    values.length > 500 ||
    typeof page.hasMore !== 'boolean' ||
    !Number.isSafeInteger(page.nextCursor) ||
    (values.length ? page.nextCursor <= after : page.hasMore || page.nextCursor !== after)
  )
    throw Error('Invalid sync page');
  if (!values.length) return;
  await db.transaction('rw', db.pullRows, async () => {
    if ('rows' in page) {
      let cursor = after;
      const rows = page.rows.map((row) => {
        if (
          !gardenTables.some((t) => t === row.table) ||
          !Number.isSafeInteger(row.seq) ||
          row.seq <= cursor
        )
          throw Error('Invalid snapshot order');
        cursor = row.seq;
        const data = syncedTableSchemas[row.table].parse(row.data);
        if (data.id !== row.rowId || !row.clocks.id) throw Error('Invalid snapshot identity');
        for (const [field, clock] of Object.entries(row.clocks)) {
          if (!Object.hasOwn(data, field) || typeof clock !== 'string')
            throw Error('Invalid snapshot field');
          parseHlc(clock);
        }
        return {
          run,
          key: rowKey(row),
          table: row.table,
          rowId: row.rowId,
          data,
          clocks: row.clocks,
        };
      });
      if (cursor !== page.nextCursor) throw Error('Invalid snapshot cursor');
      await db.pullRows.bulkPut(rows);
    } else {
      // Older servers return the operation log.
      const ops = page.ops.map((o) => opSchema.parse(o));
      const keys = [...new Set(ops.map(rowKey))];
      const prior = await db.pullRows.bulkGet(keys.map((key) => [run, key]));
      const grouped = new Map(keys.map((key, i) => [key, prior[i]]));
      for (const op of ops) {
        if (!gardenTables.some((t) => t === op.table)) throw Error('Unexpected table');
        parseHlc(op.hlc);
        const key = rowKey(op);
        const row = grouped.get(key) ?? {
          run,
          key,
          table: op.table,
          rowId: op.rowId,
          data: {},
          clocks: {},
        };
        updateFields(row.clocks, op, row.data);
        grouped.set(key, row);
      }
      await db.pullRows.bulkPut(keys.map((key) => grouped.get(key)!));
    }
  });
}

function nextRows(run: string, after: string, prefix = '') {
  return db.pullRows
    .where('[run+key]')
    .between([run, after || prefix], [run, prefix + '\uffff'], false, false)
    .limit(100)
    .toArray();
}

export async function stagePhotos(run: string, download: (id: string) => Promise<PhotoPreview>) {
  let after = '';
  for (;;) {
    const rows = await nextRows(run, after, 'journal_entries:');
    if (!rows.length) return;
    after = rows.at(-1)!.key;
    for (const row of rows) {
      if (row.table !== 'journal_entries' || row.data.deletedAt) continue;
      const ids =
        row.data.photoIds ??
        (row.data.deletedAt === null ? (await db.journal_entries.get(row.rowId))?.photoIds : []);
      if (!Array.isArray(ids)) continue;
      for (const value of ids) {
        const id = ulidSchema.parse(value);
        if (
          (await db.photoPreviews.get(id)) ||
          (await db.localPhotos.where(':id').equals(id).count()) ||
          (await db.pullPhotos.get([run, id]))
        )
          continue;
        await db.pullPhotos.put({ run, id, preview: await download(id) });
      }
    }
  }
}

export async function discardPull(run: string) {
  await db.transaction('rw', [db.pullRows, db.pullPhotos], async () => {
    for (const table of [db.pullRows, db.pullPhotos]) {
      await table.where('run').equals(run).delete();
      // Clean up interrupted downloads without disturbing other live tabs.
      await table
        .where('run')
        .below(String(Date.now() - 86400000) + ':')
        .delete();
    }
  });
}

export async function commitPull(session: Binding, run: string, cursor: number, history?: string) {
  if (!Number.isSafeInteger(cursor) || cursor <= session.cursor)
    throw Error('Invalid server cursor');
  await db.transaction('rw', stores(), async () => {
    const current = await checkSession(session);
    if (current.cursor !== session.cursor) return;
    let max = '',
      after = '';
    for (;;) {
      const batch = await nextRows(run, after);
      if (!batch.length) break;
      after = batch.at(-1)!.key;
      const stored = await db.syncClocks.bulkGet(batch.map((r) => r.key));
      const clocks = new Map(batch.map((r, i) => [r.key, stored[i]?.fields ?? {}]));
      await db.outbox
        .where('[table+rowId]')
        .anyOf(batch.map((r) => [r.table, r.rowId]))
        .each((op) => {
          updateFields(clocks.get(rowKey(op))!, op);
        });
      const writes = new Map<SyncedTable, SyncedRows[SyncedTable][]>();
      for (const { key, table, rowId, data, clocks: remote } of batch) {
        const fields = clocks.get(key)!;
        const patch: Record<string, unknown> = {};
        for (const [field, hlc] of Object.entries(remote)) {
          if (hlc > max) max = hlc;
          if (!Object.hasOwn(fields, field) || hlc > fields[field]!) {
            fields[field] = hlc;
            patch[field] = data[field];
          }
        }
        if (!Object.keys(patch).length) continue;
        const prior = await db.syncedTable(table).get(rowId);
        const row = syncedTableSchemas[table].parse({ deletedAt: null, ...prior, ...patch });
        if (row.id !== rowId || ('householdId' in row && row.householdId !== session.householdId))
          throw Error('Unexpected garden record');
        if ('photoIds' in row) {
          const after = row.deletedAt ? [] : row.photoIds;
          const before = prior && 'photoIds' in prior ? prior.photoIds : [];
          for (const id of before)
            if (!after.includes(id)) {
              await db.localPhotos.delete(id);
              await db.photoPreviews.delete(id);
            }
          for (const id of after) {
            const staged = await db.pullPhotos.get([run, id]);
            if (staged) await db.photoPreviews.put(staged.preview, id);
            else if (
              !(await db.photoPreviews.get(id)) &&
              !(await db.localPhotos.where(':id').equals(id).count())
            )
              throw Error('A journal photo is missing. Sync will retry.');
          }
        }
        if (!writes.has(table)) writes.set(table, []);
        writes.get(table)!.push(row);
      }
      for (const [table, rows] of writes) await db.syncedTable(table).bulkPut(rows);
      await db.syncClocks.bulkPut(Array.from(clocks, ([key, fields]) => ({ key, fields })));
    }
    if (!after || run < String(Date.now() - 86400000) + ':')
      throw Error('Missing or expired staged sync data');
    if (max) {
      const old = (await db.device_state.get('hlc'))?.value ?? null;
      await db.device_state.put({
        key: 'hlc',
        value: advanceHlc(old, max, Date.now(), await getDeviceId()),
      });
    }
    await db.device_state.put({
      key: 'syncBinding',
      value: JSON.stringify({ ...current, cursor, ...(history ? { history } : {}) }),
    });
  });
}
