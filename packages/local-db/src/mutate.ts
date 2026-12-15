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

export async function mutate<T extends SyncedTable>(
  table: T,
  rowId: string,
  patch: Partial<Omit<SyncedRows[T], 'id'>>,
): Promise<SyncedRows[T]> {
  if (!rowId) throw new Error('Row ID cannot be empty.');
  const target = db.syncedTable(table);
  let result!: SyncedRows[T];
  await db.transaction('rw', [target, db.outbox, db.device_state], async () => {
    const prior = await target.get(rowId);
    const now = new Date(clock()).toISOString();
    const cleanPatch = { ...patch, id: rowId, updatedAt: now } as Record<string, unknown>;
    if (!prior) cleanPatch.createdAt = (patch as Record<string, unknown>).createdAt ?? now;
    const candidate = {
      ...(!prior ? { createdAt: now, deletedAt: null } : {}),
      ...prior,
      ...cleanPatch,
    };
    const parsed = syncedTableSchemas[table].parse(candidate) as SyncedRows[T];
    const deviceId = await getDeviceId();
    const storedClock = await db.device_state.get('hlc');
    const hlc = tickHlc(storedClock?.value ?? null, clock(), deviceId);
    await target.put(parsed);
    const op: Op = {
      id: ulidSchema.parse(ulid()),
      deviceId,
      hlc,
      table,
      rowId: ulidSchema.parse(rowId),
      kind: !prior ? 'put' : parsed.deletedAt !== null ? 'delete' : 'patch',
      patch: cleanPatch,
    };
    await db.outbox.add(op);
    await db.device_state.put({ key: 'hlc', value: hlc });
    result = parsed;
  });
  return result;
}
