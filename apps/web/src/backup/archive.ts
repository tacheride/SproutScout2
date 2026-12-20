import { db, type Profile, type SyncedRows } from '@sproutscout/local-db';
import {
  isoDateSchema,
  syncedTableSchemas,
  timestampSchema,
  ulidSchema,
} from '@sproutscout/shared';
import type { Settings } from '../weather/local.js';
import { createZip, maxArchiveBytes, readZip } from './zip.js';

const format = 'sproutscout-garden';
const version = 1;
const tables = [
  'gardens',
  'areas',
  'plantings',
  'tasks',
  'plant_overrides',
  'journal_entries',
  'photos',
] as const;
type ArchiveTable = (typeof tables)[number];
type Rows = { [K in ArchiveTable]: SyncedRows[K][] };
type Weather = Record<string, Settings>;
export type Archive = {
  manifest: {
    format: typeof format;
    version: typeof version;
    createdAt: string;
    profile: Profile | null;
    householdId: string | null;
    rows: Rows;
    weather: Weather;
    photoIds: string[];
  };
  photos: Map<string, ArrayBuffer>;
};

const dataTables = () => [...tables.map((t) => db.syncedTable(t)), db.device_state, db.localPhotos];
const weatherKey = (id: string) => 'sproutscout.weather.' + id;
const photoPath = (id: string) => 'photos/' + id + '.jpg';
const object = (value: unknown): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalidBackup();
  return value as Record<string, unknown>;
};

function invalidBackup(): never {
  throw new Error('The backup contains invalid garden data.');
}

function parseProfile(value: unknown): Profile | null {
  if (value === null) return null;
  const { name, units, theme } = object(value);
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    (units !== 'imperial' && units !== 'metric') ||
    (theme !== 'light' && theme !== 'dark')
  )
    invalidBackup();
  return { name, units, theme };
}

function parseWeather(value: unknown): Settings {
  const { source, thresholdC, tasks, lows, location } = object(value);
  if (
    (source !== 'manual' && source !== 'live' && source !== 'off') ||
    typeof thresholdC !== 'number' ||
    !Number.isFinite(thresholdC) ||
    typeof tasks !== 'boolean' ||
    !Array.isArray(lows)
  )
    invalidBackup();
  const prefs: Settings = {
    source,
    thresholdC,
    tasks,
    lows: lows.map((entry) => {
      const { night, lowC } = object(entry);
      if (typeof lowC !== 'number' || !Number.isFinite(lowC)) invalidBackup();
      return { night: isoDateSchema.parse(night), lowC };
    }),
  };
  if (location !== undefined) {
    const { latitude, longitude } = object(location);
    if (
      typeof latitude !== 'number' ||
      !Number.isFinite(latitude) ||
      Math.abs(latitude) > 90 ||
      typeof longitude !== 'number' ||
      !Number.isFinite(longitude) ||
      Math.abs(longitude) > 180
    )
      invalidBackup();
    prefs.location = { latitude, longitude };
  }
  if (source === 'live' && !prefs.location) invalidBackup();
  return prefs;
}

function parseRows(value: unknown): Rows {
  const input = object(value);
  const rows = Object.fromEntries(
    tables.map((table) => {
      const parsed = syncedTableSchemas[table].array().parse(input[table]);
      if (new Set(parsed.map(({ id }) => id)).size !== parsed.length) invalidBackup();
      return [table, parsed];
    }),
  ) as Rows;
  for (const garden of rows.gardens) {
    new Intl.DateTimeFormat('en', { timeZone: garden.timezone });
  }
  for (const photo of rows.photos) photo.path = null;
  return rows;
}

function validateLinks(rows: Rows, householdId: string | null, photoIds: string[]) {
  const gardens = new Set<string>(rows.gardens.map(({ id }) => id));
  const areas = new Map(rows.areas.map((row) => [row.id, row]));
  const plantings = new Map<string, SyncedRows['plantings']>(
    rows.plantings.map((row) => [row.id, row]),
  );
  const photos = new Set(photoIds);
  for (const row of [...rows.gardens, ...rows.plant_overrides, ...rows.photos]) {
    if (row.householdId !== householdId) invalidBackup();
  }
  for (const area of rows.areas) {
    if (!gardens.has(area.gardenId)) invalidBackup();
    for (const assignments of Object.values(area.blocks?.seasons ?? {})) {
      for (const assignment of assignments) {
        if (assignment?.plantingIds.some((id) => plantings.get(id)?.areaId !== area.id)) {
          invalidBackup();
        }
      }
    }
  }
  for (const row of rows.plantings) {
    if (!areas.has(row.areaId)) invalidBackup();
  }
  for (const row of [...rows.tasks, ...rows.journal_entries]) {
    if (!gardens.has(row.gardenId)) invalidBackup();
    if (row.areaId && areas.get(row.areaId)?.gardenId !== row.gardenId) invalidBackup();
    if (row.plantingId) {
      const planting = plantings.get(row.plantingId);
      if (
        !planting ||
        areas.get(planting.areaId)?.gardenId !== row.gardenId ||
        (row.areaId && row.areaId !== planting.areaId)
      )
        invalidBackup();
    }
    if ('photoIds' in row && !row.deletedAt && row.photoIds.some((id) => !photos.has(id))) {
      invalidBackup();
    }
  }
}

function validateJpeg<T extends ArrayBufferLike>(
  bytes: Uint8Array<T> | undefined,
): asserts bytes is Uint8Array<T> {
  if (
    !bytes ||
    bytes.length < 5 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  )
    invalidBackup();
}

async function snapshot(): Promise<Archive> {
  const rows = parseRows(
    Object.fromEntries(
      await Promise.all(
        tables.map(async (table) => [table, await db.syncedTable(table).toArray()]),
      ),
    ),
  );
  const [profile, household, photoKeys] = await Promise.all([
    db.device_state.get('profile'),
    db.device_state.get('localHouseholdId'),
    db.localPhotos.toCollection().primaryKeys(),
  ]);
  const photoIds = photoKeys.map((id) => ulidSchema.parse(id));
  const householdId = household ? ulidSchema.parse(household.value) : null;
  validateLinks(rows, householdId, photoIds);
  const localPhotos = await db.localPhotos.bulkGet(photoIds);
  const weather = Object.fromEntries(
    rows.gardens.flatMap(({ id }) => {
      const settings = localStorage.getItem(weatherKey(id));
      return settings === null ? [] : [[id, parseWeather(JSON.parse(settings))]];
    }),
  );
  const photos = new Map<string, ArrayBuffer>();
  for (const [index, id] of photoIds.entries()) {
    const file = localPhotos[index];
    if (!file) invalidBackup();
    validateJpeg(new Uint8Array(file));
    photos.set(id, file);
  }
  return {
    manifest: {
      format,
      version,
      createdAt: new Date().toISOString(),
      profile: profile ? parseProfile(JSON.parse(profile.value)) : null,
      householdId,
      rows,
      weather,
      photoIds,
    },
    photos,
  };
}

export function encodeArchive({ manifest, photos }: Archive) {
  const entries = Object.fromEntries(
    Array.from(photos, ([id, data]) => [photoPath(id), new Uint8Array(data)]),
  );
  entries['garden.json'] = new TextEncoder().encode(JSON.stringify(manifest));
  return createZip(entries);
}

export function decodeArchive(buffer: ArrayBuffer): Archive {
  const files = readZip(buffer);
  const json = files.get('garden.json');
  if (!json) invalidBackup();
  let input: Record<string, unknown>;
  try {
    input = object(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json)));
  } catch {
    invalidBackup();
  }
  if (input.format !== format) invalidBackup();
  if (input.version !== version) {
    throw new Error('This backup uses a version that this app cannot restore.');
  }
  try {
    const createdAt = timestampSchema.parse(input.createdAt);
    const profile = parseProfile(input.profile);
    const householdId = ulidSchema.nullable().parse(input.householdId);
    const rows = parseRows(input.rows);
    const gardenIds = new Set<string>(rows.gardens.map(({ id }) => id));
    const weather = Object.fromEntries(
      Object.entries(object(input.weather)).map(([id, prefs]) => {
        if (!gardenIds.has(id)) invalidBackup();
        return [id, parseWeather(prefs)];
      }),
    );
    const photoIds = ulidSchema.array().parse(input.photoIds);
    if (new Set(photoIds).size !== photoIds.length || files.size !== photoIds.length + 1)
      invalidBackup();
    validateLinks(rows, householdId, photoIds);
    const photos = new Map<string, ArrayBuffer>();
    for (const id of photoIds) {
      const bytes = files.get(photoPath(id));
      validateJpeg(bytes);
      photos.set(id, bytes.slice().buffer);
    }
    return {
      manifest: { format, version, createdAt, profile, householdId, rows, weather, photoIds },
      photos,
    };
  } catch {
    invalidBackup();
  }
}

export async function inspectBackup(file: File) {
  if (file.size > maxArchiveBytes) throw new Error('This file is too large to restore.');
  return decodeArchive(await file.arrayBuffer());
}

export async function makeBackup() {
  return encodeArchive(await db.transaction('r', dataTables(), snapshot));
}

export const connectedMessage = 'Disconnect garden sync on this device before restoring a backup.';

export async function restoreBackup(
  archive: Archive,
  saveSafetyCopy: (bytes: Uint8Array<ArrayBuffer>) => void,
) {
  const { manifest, photos } = archive;
  const weatherChanges = new Map<string, string | null>();
  try {
    await db.transaction(
      'rw',
      [...dataTables(), db.outbox, db.syncClocks, db.pendingPhotos, db.households, db.users],
      async () => {
        if (await db.device_state.get('sync')) throw new Error(connectedMessage);
        const before = await snapshot();
        saveSafetyCopy(encodeArchive(before));
        for (const table of tables) {
          await db.syncedTable(table).clear();
          await db.syncedTable(table).bulkAdd(manifest.rows[table]);
        }
        await db.localPhotos.clear();
        await db.localPhotos.bulkAdd([...photos.values()], [...photos.keys()]);
        await db.pendingPhotos.clear();
        await db.outbox.clear();
        await db.syncClocks.clear();
        await db.households.clear();
        await db.users.clear();
        await db.device_state.bulkDelete(['profile', 'localHouseholdId', 'sync', 'syncBinding']);
        if (manifest.profile)
          await db.device_state.put({ key: 'profile', value: JSON.stringify(manifest.profile) });
        if (manifest.householdId)
          await db.device_state.put({ key: 'localHouseholdId', value: manifest.householdId });

        const gardenIds = new Set(
          [...before.manifest.rows.gardens, ...manifest.rows.gardens].map(({ id }) => id),
        );
        for (const id of gardenIds) {
          const key = weatherKey(id);
          const prefs = manifest.weather[id];
          const value = prefs
            ? JSON.stringify({
                ...prefs,
                source: prefs.source === 'live' ? 'off' : prefs.source,
              })
            : null;
          const cache = key + '.forecast';
          weatherChanges.set(key, localStorage.getItem(key));
          weatherChanges.set(cache, localStorage.getItem(cache));
          setLocal(key, value);
          setLocal(cache, null);
        }
      },
    );
  } catch (error) {
    for (const [key, value] of weatherChanges) setLocal(key, value);
    throw error;
  }
  for (const [key] of weatherChanges) {
    if (!key.endsWith('.forecast')) window.dispatchEvent(new StorageEvent('storage', { key }));
  }
}

function setLocal(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
}
