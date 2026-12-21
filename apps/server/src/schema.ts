import type { GardenBlocks, GrowingSettings } from '@sproutscout/shared';
import { sql } from 'drizzle-orm';
import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const baseColumns = () => ({
  id: text('id').primaryKey(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
  clocks: text('clocks', { mode: 'json' }).$type<Record<string, string>>().notNull().default({}),
});

export const households = sqliteTable('households', {
  ...baseColumns(),
  name: text('name').notNull(),
  inviteCode: text('invite_code').notNull(),
});

export const users = sqliteTable('users', {
  ...baseColumns(),
  householdId: text('household_id').notNull(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['owner', 'member'] }).notNull(),
  calendarToken: text('calendar_token').notNull(),
});

export const gardens = sqliteTable('gardens', {
  ...baseColumns(),
  householdId: text('household_id').notNull(),
  name: text('name').notNull(),
  latitude: real('latitude'),
  longitude: real('longitude'),
  timezone: text('timezone').notNull(),
  hardinessZone: text('hardiness_zone'),
  lastSpringFrost: text('last_spring_frost'),
  firstFallFrost: text('first_fall_frost'),
  frostAlertThresholdC: real('frost_alert_threshold_c').notNull(),
});

export const areas = sqliteTable('areas', {
  ...baseColumns(),
  gardenId: text('garden_id').notNull(),
  kind: text('kind').notNull(),
  bedType: text('bed_type', { enum: ['raised', 'ground'] }),
  name: text('name').notNull(),
  shape: text('shape').notNull(),
  widthCm: real('width_cm'),
  heightCm: real('height_cm'),
  diameterCm: real('diameter_cm'),
  pointsCm: text('points_cm', { mode: 'json' }).$type<Array<{ x: number; y: number }> | null>(),
  xCm: real('x_cm').notNull(),
  yCm: real('y_cm').notNull(),
  rotationDeg: real('rotation_deg').notNull(),
  sun: text('sun').notNull(),
  notes: text('notes'),
  blocks: text('blocks', { mode: 'json' }).$type<GardenBlocks>(),
});

export const plantOverrides = sqliteTable('plant_overrides', {
  ...baseColumns(),
  householdId: text('household_id').notNull(),
  plantId: text('plant_id').notNull(),
  field: text('field').notNull(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
});

export const plantings = sqliteTable('plantings', {
  ...baseColumns(),
  areaId: text('area_id').notNull(),
  plantId: text('plant_id').notNull(),
  label: text('label'),
  method: text('method').notNull(),
  xCm: real('x_cm'),
  yCm: real('y_cm'),
  regionPointsCm: text('region_points_cm', { mode: 'json' }).$type<Array<{
    x: number;
    y: number;
  }> | null>(),
  regionPattern: text('region_pattern'),
  quantity: integer('quantity').notNull(),
  spacingCmOverride: real('spacing_cm_override'),
  sowIndoorDate: text('sow_indoor_date'),
  sowDate: text('sow_date'),
  transplantDate: text('transplant_date'),
  harvestStart: text('harvest_start'),
  harvestEnd: text('harvest_end'),
  removeDate: text('remove_date'),
  status: text('status').notNull(),
  successionGroupId: text('succession_group_id'),
  notes: text('notes'),
  growing: text('growing', { mode: 'json' }).$type<GrowingSettings>(),
});

export const tasks = sqliteTable(
  'tasks',
  {
    ...baseColumns(),
    gardenId: text('garden_id').notNull(),
    plantingId: text('planting_id'),
    areaId: text('area_id'),
    type: text('type').notNull(),
    title: text('title').notNull(),
    notes: text('notes'),
    dueDate: text('due_date').notNull(),
    completedAt: text('completed_at'),
    completedByUserId: text('completed_by_user_id'),
    snoozedUntil: text('snoozed_until'),
    source: text('source').notNull(),
    ruleKey: text('rule_key'),
    userEdited: integer('user_edited', { mode: 'boolean' }).notNull(),
    recurrence: text('recurrence'),
    assigneeUserId: text('assignee_user_id'),
  },
  (table) => [
    uniqueIndex('tasks_generated_rule_unique')
      .on(table.plantingId, table.ruleKey)
      .where(sql`${table.source} = 'generated' AND ${table.deletedAt} IS NULL`),
  ],
);

export const journalEntries = sqliteTable('journal_entries', {
  ...baseColumns(),
  gardenId: text('garden_id').notNull(),
  areaId: text('area_id'),
  plantingId: text('planting_id'),
  date: text('date').notNull(),
  text: text('text').notNull(),
  harvestWeightG: real('harvest_weight_g'),
  photoIds: text('photo_ids', { mode: 'json' }).$type<string[]>().notNull(),
});

export const photos = sqliteTable('photos', {
  ...baseColumns(),
  householdId: text('household_id').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  bytes: integer('bytes').notNull(),
  path: text('path'),
});

export const ops = sqliteTable(
  'ops',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    id: text('id').notNull().unique(),
    householdId: text('household_id').references(() => households.id),
    deviceId: text('device_id').notNull(),
    hlc: text('hlc').notNull(),
    table: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    kind: text('kind').notNull(),
    patch: text('patch', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  },
  (table) => [index('ops_household_seq').on(table.householdId, table.seq)],
);

export const syncRows = sqliteTable(
  'sync_rows',
  {
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    table: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    data: text('data', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    clocks: text('clocks', { mode: 'json' }).$type<Record<string, string>>().notNull(),
    lastSeq: integer('last_seq').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.householdId, table.table, table.rowId] }),
    index('sync_rows_household_seq').on(table.householdId, table.lastSeq),
  ],
);

export const photoBlobs = sqliteTable(
  'photo_blobs',
  {
    householdId: text('household_id')
      .notNull()
      .references(() => households.id),
    id: text('id').notNull(),
    jpeg: blob('jpeg', { mode: 'buffer' }).notNull(),
    thumbnail: blob('thumbnail', { mode: 'buffer' }),
    uploadHash: text('upload_hash'),
  },
  (table) => [primaryKey({ columns: [table.householdId, table.id] })],
);

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: text('created_at').notNull(),
  lastSeenAt: text('last_seen_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: text('created_at').notNull(),
});

export const weatherCache = sqliteTable('weather_cache', {
  gardenId: text('garden_id').primaryKey(),
  payload: text('payload', { mode: 'json' }).$type<unknown>().notNull(),
  fetchedAt: text('fetched_at').notNull(),
  expiresAt: text('expires_at').notNull(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const schema = {
  households,
  users,
  gardens,
  areas,
  plantOverrides,
  plantings,
  tasks,
  journalEntries,
  photos,
  ops,
  syncRows,
  photoBlobs,
  sessions,
  pushSubscriptions,
  weatherCache,
  settings,
};
