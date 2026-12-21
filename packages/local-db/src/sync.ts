import { useLiveQuery } from 'dexie-react-hooks';
import {
  opSchema,
  syncedTableSchemas,
  ulidSchema,
  type Op,
  type Ulid,
  type SyncedTable,
} from '@sproutscout/shared';
import { db, type SyncedRows } from './database.js';
import { getDeviceId } from './mutate.js';
import { advanceHlc, tickHlc, parseHlc } from './clock.js';
import { newId, type Profile } from './profile.js';

export const gardenTables = [
  'gardens',
  'areas',
  'plantings',
  'plant_overrides',
  'tasks',
  'journal_entries',
] as const;
export type Household = {
  userId: Ulid;
  members: { id: Ulid; displayName: string; role: 'owner' | 'member' }[];
};
export type Account = { householdId: string; profile: Profile } & Partial<Household>;
function directory(account: Account): Household | undefined {
  if (!account.userId || !account.members) return;
  return { userId: account.userId, members: account.members };
}
export function useHousehold() {
  return useLiveQuery(async () => (await binding())?.household ?? null, []);
}
export async function refreshHousehold(session: Binding, account: Account) {
  const household = directory(account);
  if (!household) return;
  if (session.household && session.household.userId !== household.userId)
    throw Error('Sign in with the original account for this browser.');
  if (JSON.stringify(session.household) === JSON.stringify(household)) return;
  await db.transaction('rw', db.device_state, async () => {
    const current = await checkSession(session);
    await db.device_state.put({
      key: 'syncBinding',
      value: JSON.stringify({ ...current, household }),
    });
  });
}
export type Binding = {
  household?: Household | undefined;
  householdId: string;
  cursor: number;
  token: string;
};
export function useSyncState() {
  return useLiveQuery(
    async () => ({
      enabled: !!(await db.device_state.get('sync')),
      linked: !!(await db.device_state.get('syncBinding')),
      pending: await db.outbox.count(),
    }),
    [],
  );
}
function stores() {
  return [
    db.device_state,
    db.syncClocks,
    db.localPhotos,
    db.pendingPhotos,
    db.outbox,
    ...gardenTables.map((t) => db.syncedTable(t)),
  ];
}
export async function binding() {
  const [active, state] = await db.device_state.bulkGet(['sync', 'syncBinding']);
  return active && state ? (JSON.parse(state.value) as Binding) : null;
}
async function checkSession(expected: Binding) {
  const current = await binding();
  if (!current || current.token !== expected.token || current.householdId !== expected.householdId)
    throw Error('The connection changed. Retry sync.');
  return current;
}
export async function unlink() {
  await db.device_state.delete('sync');
}
export async function link(account: Account, register: boolean) {
  const householdId = ulidSchema.parse(account.householdId);
  await db.transaction('rw', stores(), async () => {
    const state = await db.device_state.get('syncBinding');
    const prior: Binding | undefined = state && JSON.parse(state.value);
    const local = await db.device_state.get('localHouseholdId');
    if ((prior && prior.householdId !== householdId) || (local && local.value !== householdId))
      throw Error('This browser belongs to another garden. Use a separate browser profile.');
    if (prior?.household && prior.household.userId !== account.userId)
      throw Error('Use a separate browser profile for a different household member.');
    if (register) {
      if (!local || !(await db.gardens.count())) throw Error('Create a garden first.');
      // Seed complete rows instead of replaying old undo history or missing photo references.
      const deviceId = await getDeviceId();
      let clock = (await db.device_state.get('hlc'))?.value ?? null;
      await db.syncClocks.clear();
      await db.pendingPhotos.clear();
      await db.outbox.clear();
      for (const table of gardenTables) {
        const rows = await db.syncedTable(table).toArray();
        const ops: Op[] = rows.map((row) => {
          clock = tickHlc(clock, Date.now(), deviceId);
          return {
            id: newId(),
            deviceId,
            hlc: clock,
            table,
            rowId: row.id,
            kind: 'put',
            patch: { ...row },
          };
        });
        await db.outbox.bulkAdd(ops);
      }
      if (clock) await db.device_state.put({ key: 'hlc', value: clock });
    } else if (!prior) {
      for (const table of gardenTables) {
        if (await db.syncedTable(table).count())
          throw Error(
            'This browser already contains garden data. Sign in from an empty browser instead.',
          );
      }
      if (await db.outbox.count()) throw Error('This browser has unlinked edits.');
      await db.device_state.put({ key: 'localHouseholdId', value: householdId });
      await db.device_state.put({ key: 'profile', value: JSON.stringify(account.profile) });
    }
    const next: Binding = {
      householdId,
      cursor: register ? 0 : (prior?.cursor ?? 0),
      token: newId(),
      household: directory(account),
    };
    await db.device_state.put({ key: 'syncBinding', value: JSON.stringify(next) });
    await db.device_state.put({ key: 'sync', value: 'on' });
  });
}

function rowKey(op: Op) {
  return op.table + ':' + op.rowId;
}
function updateFields(fields: Record<string, string>, op: Op, patch?: Record<string, unknown>) {
  for (const [key, value] of Object.entries(op.patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype')
      throw Error('Invalid field');
    if (!Object.hasOwn(fields, key) || op.hlc > fields[key]!) {
      fields[key] = op.hlc;
      if (patch) patch[key] = value;
    }
  }
}

// Keep the clocks of acknowledged writes so older server pages cannot roll them back.
export async function acknowledge(session: Binding, ops: Op[]) {
  await db.transaction('rw', [db.device_state, db.outbox, db.syncClocks], async () => {
    await checkSession(session);
    const keys = [...new Set(ops.map(rowKey))];
    const stored = await db.syncClocks.bulkGet(keys);
    const clocks = new Map(keys.map((key, i) => [key, stored[i]?.fields ?? {}]));
    for (const op of ops) updateFields(clocks.get(rowKey(op))!, op);
    await db.syncClocks.bulkPut(Array.from(clocks, ([key, fields]) => ({ key, fields })));
    await db.outbox.bulkDelete(ops.map((o) => o.id));
  });
}

export async function applyRemote(
  session: Binding,
  events: Op[],
  cursor: number,
  photos: Map<string, ArrayBuffer>,
) {
  if (!Number.isSafeInteger(cursor) || cursor <= session.cursor)
    throw Error('Invalid server cursor');
  const ops = events.map((event) => opSchema.parse(event));
  await db.transaction('rw', stores(), async () => {
    const current = await checkSession(session);
    if (current.cursor !== session.cursor) return; // A different tab already applied this page.
    const groups = new Map<string, Op[]>();
    let max = '';
    for (const op of ops) {
      if (!gardenTables.some((t) => t === op.table)) throw Error('Unexpected table');
      parseHlc(op.hlc);
      if (op.hlc > max) max = op.hlc;
      const key = rowKey(op);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(op);
    }
    const clocks = new Map<string, Record<string, string>>();
    const keys = [...groups.keys()];
    const stored = await db.syncClocks.bulkGet(keys);
    keys.forEach((key, i) => clocks.set(key, stored[i]?.fields ?? {}));
    // A local edit can land while a pull or photo download is in flight.
    for (const op of await db.outbox.toArray()) {
      const fields = clocks.get(rowKey(op));
      if (fields) updateFields(fields, op);
    }
    const writes = new Map<SyncedTable, SyncedRows[SyncedTable][]>();
    for (const [key, changes] of groups) {
      const { table, rowId } = changes[0]!;
      const fields = clocks.get(key)!;
      const patch: Record<string, unknown> = {};
      for (const op of changes) updateFields(fields, op, patch);
      if (!Object.keys(patch).length) continue;
      const prior = await db.syncedTable(table).get(rowId);
      const row = syncedTableSchemas[table].parse({ deletedAt: null, ...prior, ...patch });
      if (row.id !== rowId || ('householdId' in row && row.householdId !== session.householdId))
        throw Error('Unexpected garden record');
      if ('photoIds' in row) {
        const after = row.deletedAt ? [] : row.photoIds;
        const before = prior && 'photoIds' in prior ? prior.photoIds : [];
        for (const id of before) if (!after.includes(id)) await db.localPhotos.delete(id);
        for (const id of after) {
          const file = photos.get(id);
          if (file) await db.localPhotos.put(file, id);
          else if (!(await db.localPhotos.get(id)))
            throw Error('A journal photo is missing. Sync will retry.');
        }
      }
      if (!writes.has(table)) writes.set(table, []);
      writes.get(table)!.push(row);
    }
    for (const [table, rows] of writes) await db.syncedTable(table).bulkPut(rows);
    await db.syncClocks.bulkPut(Array.from(clocks, ([key, fields]) => ({ key, fields })));
    if (max) {
      const old = (await db.device_state.get('hlc'))?.value ?? null;
      await db.device_state.put({
        key: 'hlc',
        value: advanceHlc(old, max, Date.now(), await getDeviceId()),
      });
    }
    await db.device_state.put({
      key: 'syncBinding',
      value: JSON.stringify({ ...current, cursor }),
    });
  });
}
