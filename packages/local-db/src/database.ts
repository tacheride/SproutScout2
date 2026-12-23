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

export type PhotoPreview = { jpeg: ArrayBuffer; fullBytes: number };

export interface DeviceRecord {
  key:
    | 'deviceId'
    | 'hlc'
    | 'localHouseholdId'
    | 'profile'
    | 'sync'
    | 'syncBinding'
    | 'lastSync'
    | 'offlinePhotos';
  value: string;
}

export type PullRow = {
  run: string;
  key: string;
  table: SyncedTable;
  rowId: string;
  data: Record<string, unknown>;
  clocks: Record<string, string>;
};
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
  photoPreviews!: Table<PhotoPreview, string>;
  localPhotos!: Table<ArrayBuffer, string>;
  pendingPhotos!: Table<ArrayBuffer, string>;
  pullRows!: Table<PullRow, [string, string]>;
  pullPhotos!: Table<{ run: string; id: string; preview: PhotoPreview }, [string, string]>;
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
    this.version(5).stores({ photoPreviews: '' });
    this.version(6).stores({
      tasks: '&id, gardenId, areaId, plantingId, dueDate, updatedAt, deletedAt, [gardenId+dueDate]',
      journal_entries:
        '&id, gardenId, areaId, plantingId, date, updatedAt, deletedAt, [gardenId+date+createdAt], [plantingId+date+createdAt], [areaId+date+createdAt]',
      outbox: '&id, hlc, table, rowId, [table+rowId]',
      pullRows: '[run+key], run',
      pullPhotos: '[run+id], run',
    });
  }

  syncedTable(table: SyncedTable): Table<SyncedRows[SyncedTable], string> {
    return this.table(table) as Table<SyncedRows[SyncedTable], string>;
  }
}

export const db = new SproutScoutDatabase();
