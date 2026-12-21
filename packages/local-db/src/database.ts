import Dexie, { type Table } from 'dexie';
import type {
  Area,
  Garden,
  Household,
  JournalEntry,
  Op,
  Photo,
  Planting,
  Plant,
  PlantRelation,
  PlantOverride,
  SyncedTable,
  Task,
  User,
} from '@sproutscout/shared';

export type SyncedRows = {
  households: Household;
  users: User;
  gardens: Garden;
  areas: Area;
  plant_overrides: PlantOverride;
  plantings: Planting;
  tasks: Task;
  journal_entries: JournalEntry;
  photos: Photo;
};

export interface DeviceRecord {
  key: 'deviceId' | 'hlc' | 'localHouseholdId' | 'profile' | 'sync' | 'syncBinding';
  value: string;
}

export class SproutScoutDatabase extends Dexie {
  catalog!: Table<{ version: string; plants: Plant[]; relations: PlantRelation[] }, string>;
  households!: Table<Household, string>;
  users!: Table<User, string>;
  gardens!: Table<Garden, string>;
  areas!: Table<Area, string>;
  plant_overrides!: Table<PlantOverride, string>;
  plantings!: Table<Planting, string>;
  tasks!: Table<Task, string>;
  journal_entries!: Table<JournalEntry, string>;
  photos!: Table<Photo, string>;
  localPhotos!: Table<ArrayBuffer, string>;
  pendingPhotos!: Table<ArrayBuffer, string>;
  syncClocks!: Table<{ key: string; fields: Record<string, string> }, string>;
  outbox!: Table<Op, string>;
  device_state!: Table<DeviceRecord, string>;

  constructor(name = 'sproutscout') {
    super(name);
    this.version(1).stores({
      households: '&id, updatedAt, deletedAt',
      users: '&id, householdId, updatedAt, deletedAt',
      gardens: '&id, householdId, updatedAt, deletedAt',
      areas: '&id, gardenId, updatedAt, deletedAt',
      plant_overrides: '&id, householdId, plantId, updatedAt, deletedAt',
      plantings: '&id, areaId, plantId, status, updatedAt, deletedAt',
      tasks: '&id, gardenId, dueDate, completedAt, updatedAt, deletedAt',
      journal_entries: '&id, gardenId, date, updatedAt, deletedAt',
      photos: '&id, householdId, updatedAt, deletedAt',
      outbox: '&id, hlc, table, rowId',
      device_state: '&key',
    });
    this.version(2).stores({ catalog: '' });
    this.version(3).stores({ localPhotos: '' });
    this.version(4).stores({ syncClocks: '&key', pendingPhotos: '' });
  }

  syncedTable(table: SyncedTable): Table<SyncedRows[SyncedTable], string> {
    return this.table(table) as Table<SyncedRows[SyncedTable], string>;
  }
}

export const db = new SproutScoutDatabase();
