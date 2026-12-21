import {
  careFields,
  syncedTableSchemas,
  ulidSchema,
  type Op,
  type SyncedTable,
} from '@sproutscout/shared';
import { ulid } from 'ulid';
import { db, type SyncedRows } from './database.js';
import { advanceHlc, tickHlc } from './clock.js';

const clock = () => Date.now();

export async function getDeviceId(): Promise<string> {
  const existing = await db.device_state.get('deviceId');
  if (existing) return existing.value;
  // Plain HTTP on a LAN lacks randomUUID. Use the same ULID generator as local rows.
  const deviceId = crypto.randomUUID?.() ?? ulid();
  await db.device_state.put({ key: 'deviceId', value: deviceId });
  return deviceId;
}

export async function getLocalHouseholdId(): Promise<string> {
  const existing = await db.device_state.get('localHouseholdId');
  if (existing) return existing.value;
  const id = ulid();
  await db.device_state.put({ key: 'localHouseholdId', value: id });
  return id;
}

export async function savePlantOverride(plantId: string, field: string, value: unknown) {
  const key = careFields.keyof().parse(field);
  const jsonValue = careFields.shape[key].parse(value);
  return db.transaction('rw', [db.plant_overrides, db.device_state, db.outbox], async () => {
    const householdId = ulidSchema.parse(await getLocalHouseholdId());
    const existing = await db.plant_overrides
      .where('plantId')
      .equals(plantId)
      .filter(
        (row) => row.householdId === householdId && row.field === field && row.deletedAt === null,
      )
      .first();
    return mutate('plant_overrides', ulidSchema.parse(existing?.id ?? ulid()), {
      householdId,
      plantId,
      field,
      value: jsonValue,
    });
  });
}

export async function removePlantOverride(id: string) {
  return mutate('plant_overrides', id, { deletedAt: new Date().toISOString() });
}

export async function observeHlc(receivedHlc: string): Promise<string> {
  let advanced = '';
  await db.transaction('rw', db.device_state, async () => {
    const [storedClock, deviceId] = await Promise.all([db.device_state.get('hlc'), getDeviceId()]);
    advanced = advanceHlc(storedClock?.value ?? null, receivedHlc, clock(), deviceId);
    await db.device_state.put({ key: 'hlc', value: advanced });
  });
  return advanced;
}

export class HistoryConflictError extends Error {}
export type EditGuard = { values: Record<string, unknown>; wholeRow: boolean };
type Mutation = { table: SyncedTable; id: string; patch: object; guard?: EditGuard };

function checkGuard(prior: Stored | undefined, guard: EditGuard) {
  if (!prior) throw new HistoryConflictError();
  const keys = new Set(Object.keys(guard.values));
  if (guard.wholeRow) for (const key of Object.keys(prior)) keys.add(key);
  for (const key of keys) {
    if (
      key !== 'updatedAt' &&
      JSON.stringify(Reflect.get(prior, key) ?? null) !== JSON.stringify(guard.values[key] ?? null)
    )
      throw new HistoryConflictError();
  }
}
type Stored = SyncedRows[SyncedTable];

// Read and write each table in bulk, retaining a validated row and a distinct
// ordered outbox operation for every change. Also support repeated IDs in a batch.
async function mutateMany(edits: Mutation[]) {
  const tables = [...new Set(edits.map((edit) => edit.table))];
  return db.transaction(
    'rw',
    [...tables.map((t) => db.syncedTable(t)), db.outbox, db.device_state],
    async () => {
      const rows = new Map<string, Stored>();
      const writes = new Map<SyncedTable, Stored[]>();
      for (const table of tables) {
        const found = await db
          .syncedTable(table)
          .bulkGet(edits.filter((e) => e.table === table).map((e) => e.id));
        for (const row of found) if (row) rows.set(table + ':' + row.id, row);
        writes.set(table, []);
      }
      const deviceId = await getDeviceId();
      let hlc = (await db.device_state.get('hlc'))?.value ?? null;
      const ops: Op[] = [];
      const changes = edits.map(({ table, id: rowId, patch, guard }) => {
        if (!rowId) throw Error('Row ID cannot be empty.');
        const key = table + ':' + rowId;
        const prior = rows.get(key);
        if (guard) checkGuard(prior, guard);
        const now = new Date(clock()).toISOString();
        const cleanPatch: Record<string, unknown> = { ...patch, id: rowId, updatedAt: now };
        if (!prior) cleanPatch.createdAt ??= now;
        const parsed = syncedTableSchemas[table].parse({
          deletedAt: null,
          ...prior,
          ...cleanPatch,
        });
        rows.set(key, parsed);
        writes.get(table)!.push(parsed);
        hlc = tickHlc(hlc, clock(), deviceId);
        ops.push({
          id: ulidSchema.parse(ulid()),
          deviceId,
          hlc,
          table,
          rowId: ulidSchema.parse(rowId),
          kind: !prior ? 'put' : parsed.deletedAt !== null ? 'delete' : 'patch',
          // A settings form can submit unchanged fields. Do not let those
          // fields overwrite an independent offline edit on another device.
          patch: prior
            ? Object.fromEntries(
                Object.entries(cleanPatch).filter(
                  ([field, value]) =>
                    field === 'id' ||
                    field === 'updatedAt' ||
                    JSON.stringify(Reflect.get(prior, field)) !== JSON.stringify(value),
                ),
              )
            : cleanPatch,
        });
        return { prior, parsed };
      });
      for (const [table, values] of writes) await db.syncedTable(table).bulkPut(values);
      await db.outbox.bulkAdd(ops);
      if (hlc) await db.device_state.put({ key: 'hlc', value: hlc });
      return changes;
    },
  );
}

export function mutate(edits: Mutation[]): ReturnType<typeof mutateMany>;
export function mutate<T extends SyncedTable>(
  table: T,
  rowId: string,
  patch: Partial<Omit<SyncedRows[T], 'id'>>,
): Promise<SyncedRows[T]>;
export async function mutate(...args: [Mutation[]] | [SyncedTable, string, object]) {
  if (args.length === 1) return mutateMany(args[0]);
  const [table, id, patch] = args;
  const changes = await mutateMany([{ table, id, patch }]);
  return changes[0]!.parsed;
}
