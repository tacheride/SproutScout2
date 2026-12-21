import { useLiveQuery } from 'dexie-react-hooks';
import { ulidSchema, type Op, type Ulid } from '@sproutscout/shared';
import { db, type PullRow } from './database.js';
import { getDeviceId } from './mutate.js';
import { tickHlc } from './clock.js';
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
  history?: string;
  token: string;
};
export async function queuedPhotoIds(ops: Op[]) {
  const ids = new Set<Ulid>();
  for (const op of ops) {
    if (op.table !== 'journal_entries' || op.patch.deletedAt) continue;
    const photos = op.patch.photoIds;
    if (Array.isArray(photos)) {
      for (const id of photos) ids.add(ulidSchema.parse(id));
    } else if (op.patch.deletedAt === null && !photos) {
      for (const id of (await db.journal_entries.get(op.rowId))?.photoIds ?? []) ids.add(id);
    }
  }
  return ids;
}

// Only the open settings screen needs the journal portion of the queue.
export function useQueuedPhotoCount() {
  return useLiveQuery(async () => {
    const ops = await db.outbox.where('table').equals('journal_entries').toArray();
    return (await queuedPhotoIds(ops)).size;
  }, []);
}

export function useSyncState() {
  return useLiveQuery(
    async () => ({
      enabled: !!(await db.device_state.get('sync')),
      linked: !!(await db.device_state.get('syncBinding')),
      pending: await db.outbox.count(),
      lastSync: (await db.device_state.get('lastSync'))?.value,
    }),
    [],
  );
}
export function stores() {
  return [
    db.device_state,
    db.syncClocks,
    db.pullRows,
    db.pullPhotos,
    db.localPhotos,
    db.photoPreviews,
    db.pendingPhotos,
    db.outbox,
    ...gardenTables.map((t) => db.syncedTable(t)),
  ];
}
export async function binding() {
  const [active, state] = await db.device_state.bulkGet(['sync', 'syncBinding']);
  return active && state ? (JSON.parse(state.value) as Binding) : null;
}
export async function checkSession(expected: Binding) {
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
        const source = db.syncedTable(table);
        let last = '';
        for (;;) {
          const rows = await source.where(':id').above(last).limit(100).toArray();
          if (!rows.length) break;
          last = rows.at(-1)!.id;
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
      ...(!register && prior?.history ? { history: prior.history } : {}),
      token: newId(),
      household: directory(account),
    };
    await db.device_state.put({ key: 'syncBinding', value: JSON.stringify(next) });
    await db.device_state.delete('lastSync');
    await db.device_state.put({ key: 'sync', value: 'on' });
  });
}

export async function rememberHistory(session: Binding, history: string) {
  await db.transaction('rw', db.device_state, async () => {
    const current = await checkSession(session);
    if (current.cursor === session.cursor && current.history !== history)
      await db.device_state.put({
        key: 'syncBinding',
        value: JSON.stringify({ ...current, history }),
      });
  });
}

export function rowKey(op: Pick<PullRow, 'table' | 'rowId'>) {
  return op.table + ':' + op.rowId;
}
export function updateFields(
  fields: Record<string, string>,
  op: Pick<Op, 'patch' | 'hlc'>,
  patch?: Record<string, unknown>,
) {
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
export async function acknowledge(session: Binding, ops: Op[], history?: string) {
  await db.transaction('rw', [db.device_state, db.outbox, db.syncClocks], async () => {
    await checkSession(session);
    const keys = [...new Set(ops.map(rowKey))];
    const stored = await db.syncClocks.bulkGet(keys);
    const clocks = new Map(keys.map((key, i) => [key, stored[i]?.fields ?? {}]));
    for (const op of ops) updateFields(clocks.get(rowKey(op))!, op);
    await db.syncClocks.bulkPut(Array.from(clocks, ([key, fields]) => ({ key, fields })));
    if (history) await rememberHistory(session, history);
    await db.outbox.bulkDelete(ops.map((o) => o.id));
  });
}
