import { useLiveQuery } from 'dexie-react-hooks';
import type { SyncedTable } from '@sproutscout/shared';
import { db, type SyncedRows } from './database.js';

export function useSyncedRow<T extends SyncedTable>(table: T, id: string | undefined) {
  return useLiveQuery(() => (id ? db.syncedTable(table).get(id) : undefined), [table, id]) as
    SyncedRows[T] | undefined;
}

export function useSyncedRows<T extends SyncedTable>(table: T) {
  return useLiveQuery(() => db.syncedTable(table).toArray(), [table]) as
    SyncedRows[T][] | undefined;
}

export function useHouseholdOverrides() {
  return useLiveQuery(async () => {
    const local = await db.device_state.get('localHouseholdId');
    if (!local) return [];
    return db.plant_overrides
      .where('householdId')
      .equals(local.value)
      .filter((row) => row.deletedAt === null)
      .toArray();
  }, []);
}

export function useSyncEnabled() {
  return useLiveQuery(async () => Boolean(await db.device_state.get('sync')), []);
}
