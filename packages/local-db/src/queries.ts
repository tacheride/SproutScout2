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

export function useAreas(gardenId: string | undefined) {
  return useLiveQuery(
    () => (gardenId ? db.areas.where('gardenId').equals(gardenId).toArray() : []),
    [gardenId],
  );
}

export async function gardenPlantings(
  gardenId: string | undefined,
  areaId?: string,
  history = false,
) {
  const ids = areaId
    ? [areaId]
    : gardenId
      ? await db.areas
          .where('gardenId')
          .equals(gardenId)
          .filter((a) => history || !a.deletedAt)
          .primaryKeys()
      : [];
  return db.plantings
    .where('areaId')
    .anyOf(ids)
    .filter((row) => history || !row.deletedAt)
    .toArray();
}
export function usePlantings(gardenId: string | undefined, areaId?: string, history = false) {
  return useLiveQuery(
    () => gardenPlantings(gardenId, areaId, history),
    [gardenId, areaId, history],
  );
}

export function usePlantingTasks(id: string) {
  return useLiveQuery(() => db.tasks.where('plantingId').equals(id).toArray(), [id]);
}

export function gardenTasks(gardenId: string, through?: string, member?: string) {
  // A snooze can delay a task but cannot make it due earlier.
  return db.tasks
    .where('[gardenId+dueDate]')
    .between([gardenId, ''], [gardenId, through ?? '9999-12-31'], true, true)
    .filter(
      (t) =>
        !t.deletedAt &&
        !t.recurrence &&
        (!through || !t.completedAt) &&
        (!member || !t.assigneeUserId || t.assigneeUserId === member),
    )
    .toArray();
}
export function useGardenTasks(gardenId: string, through?: string, member?: string) {
  return useLiveQuery(() => gardenTasks(gardenId, through, member), [gardenId, through, member]);
}

type JournalQuery = {
  area?: string | null | undefined;
  planting?: string | null | undefined;
  year?: string | undefined;
  through?: string | undefined;
  limit?: number | undefined;
};
export function journalRows(gardenId: string, options: JournalQuery = {}) {
  const { area, planting, year, through, limit } = options;
  const field = planting ? 'plantingId' : area ? 'areaId' : 'gardenId';
  const id = planting || area || gardenId;
  const low = year ? year + '-01-01' : '';
  const high = year ? year + '-12-31' : (through ?? '9999-12-31');
  const query = db.journal_entries
    .where('[' + field + '+date+createdAt]')
    .between([id, low, ''], [id, high, '\uffff'], true, true)
    .reverse()
    .filter((e) => !e.deletedAt && e.gardenId === gardenId && (!area || area === e.areaId));
  return (limit ? query.limit(limit) : query).toArray();
}
export function useJournalRows(
  gardenId: string | undefined,
  { area, planting, year, through, limit }: JournalQuery,
) {
  return useLiveQuery(
    () => (gardenId ? journalRows(gardenId, { area, planting, year, through, limit }) : []),
    [gardenId, area, planting, year, through, limit],
  );
}

export function useJournalYears(gardenId: string | undefined) {
  return useLiveQuery(async () => {
    const years: string[] = [];
    if (gardenId) {
      let upper = '9999-12-31';
      for (;;) {
        const [entry] = await journalRows(gardenId, { through: upper, limit: 1 });
        if (!entry) break;
        const year = entry.date.slice(0, 4);
        years.push(year);
        if (year === '0000') break;
        upper = String(Number(year) - 1).padStart(4, '0') + '-12-31';
      }
    }
    return years;
  }, [gardenId]);
}
