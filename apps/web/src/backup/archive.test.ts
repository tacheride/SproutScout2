import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { db, savePlantOverride, saveProfile } from '@sproutscout/local-db';
import { journalEntrySchema, ulidSchema } from '@sproutscout/shared';
import {
  connectedMessage,
  decodeArchive,
  encodeArchive,
  makeBackup,
  restoreBackup,
} from './archive.js';

const photoId = ulidSchema.parse('01JGFJJZ000000000000000003');
const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 1, 0xff, 0xd9);

async function startGarden(name: string) {
  await saveProfile(
    { name: 'Alex', units: 'metric', theme: 'light' },
    {
      name,
      timezone: 'America/Chicago',
      firstFallFrost: null,
      lastSpringFrost: null,
      hardinessZone: '7a',
    },
  );
  return (await db.gardens.toArray())[0]!;
}

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  await db.delete();
  localStorage.clear();
});

it('round-trips garden, care override and photo bytes while stripping sync records', async () => {
  const garden = await startGarden('Original');
  const key = 'sproutscout.weather.' + garden.id;
  localStorage.setItem(
    key,
    JSON.stringify({
      source: 'live',
      thresholdC: 1,
      tasks: true,
      lows: [],
      location: { latitude: 42, longitude: -86 },
    }),
  );
  localStorage.setItem(key + '.forecast', 'cached');
  await savePlantOverride('peas', 'frostTolerant', false);
  await db.localPhotos.put(jpeg.buffer, photoId);
  const archive = decodeArchive((await makeBackup()).buffer);
  expect(archive.manifest.profile?.theme).toBe('light');
  expect(archive.manifest.rows.plant_overrides[0]?.value).toBe(false);
  expect(new Uint8Array(archive.photos.get(photoId)!)).toEqual(jpeg);
  expect(archive.manifest.weather[garden.id]?.source).toBe('live');

  await startGarden('Current');
  await db.localPhotos.clear();
  await db.pendingPhotos.put(jpeg.buffer, photoId);
  await db.syncClocks.put({ key: 'gardens:' + garden.id, fields: { name: 'clock' } });
  await db.device_state.put({ key: 'syncBinding', value: 'binding' });
  const deviceId = await db.device_state.get('deviceId');
  const hlc = await db.device_state.get('hlc');
  const safety = vi.fn((bytes: Uint8Array<ArrayBuffer>) => {
    expect(decodeArchive(bytes.buffer).manifest.rows.gardens[0]?.name).toBe('Current');
  });
  await restoreBackup(archive, safety);
  expect(safety).toHaveBeenCalledOnce();
  expect((await db.gardens.toArray())[0]?.name).toBe('Original');
  expect(new Uint8Array((await db.localPhotos.get(photoId))!)).toEqual(jpeg);
  expect(await db.pendingPhotos.count()).toBe(0);
  expect(await db.outbox.count()).toBe(0);
  expect(await db.syncClocks.count()).toBe(0);
  expect(await db.device_state.get('syncBinding')).toBeUndefined();
  expect(await db.device_state.get('deviceId')).toEqual(deviceId);
  expect(await db.device_state.get('hlc')).toEqual(hlc);
  expect(JSON.parse(localStorage.getItem(key) ?? 'null')).toMatchObject({
    source: 'off',
    location: { latitude: 42, longitude: -86 },
  });
  expect(localStorage.getItem(key + '.forecast')).toBeNull();
});

it('rejects unsupported, corrupt and malformed archives before restore', async () => {
  const garden = await startGarden('Original');
  const bytes = await makeBackup();
  const archive = decodeArchive(bytes.buffer);
  const wrongVersion = { ...archive, manifest: { ...archive.manifest, version: 2 as 1 } };
  expect(() => decodeArchive(encodeArchive(wrongVersion).buffer)).toThrow('version');
  const duplicate = {
    ...archive,
    manifest: {
      ...archive.manifest,
      rows: { ...archive.manifest.rows, gardens: [garden, garden] },
    },
  };
  expect(() => decodeArchive(encodeArchive(duplicate).buffer)).toThrow('invalid garden data');
  bytes[50] = bytes[50]! ^ 0x01;
  expect(() => decodeArchive(bytes.buffer)).toThrow('valid SproutScout ZIP');
});

it('guards the replacement and aborts if the safety copy fails', async () => {
  const garden = await startGarden('Original');
  const archive = decodeArchive((await makeBackup()).buffer);
  await startGarden('Current');
  const safety = vi.fn(() => {
    throw new Error('Download unavailable');
  });
  await db.device_state.put({ key: 'sync', value: 'connected' });
  await expect(restoreBackup(archive, safety)).rejects.toThrow(connectedMessage);
  expect(safety).not.toHaveBeenCalled();
  await db.device_state.delete('sync');
  await expect(restoreBackup(archive, safety)).rejects.toThrow('Download unavailable');
  expect((await db.gardens.get(garden.id))?.name).toBe('Current');
  expect(await db.outbox.count()).toBeGreaterThan(0);
});

it('rejects broken household, garden and live photo links while preserving deleted entries', async () => {
  const garden = await startGarden('Original');
  const archive = decodeArchive((await makeBackup()).buffer);
  const missingHousehold = { ...archive, manifest: { ...archive.manifest, householdId: null } };
  expect(() => decodeArchive(encodeArchive(missingHousehold).buffer)).toThrow(
    'invalid garden data',
  );

  const entry = journalEntrySchema.parse({
    id: photoId,
    createdAt: garden.createdAt,
    updatedAt: garden.updatedAt,
    deletedAt: null,
    gardenId: garden.id,
    areaId: null,
    plantingId: null,
    date: '2026-05-12',
    text: 'Peas',
    harvestWeightG: null,
    photoIds: [photoId],
  });
  archive.manifest.rows.journal_entries.push(entry);
  expect(() => decodeArchive(encodeArchive(archive).buffer)).toThrow('invalid garden data');
  entry.deletedAt = garden.updatedAt;
  expect(decodeArchive(encodeArchive(archive).buffer).manifest.rows.journal_entries).toEqual([
    entry,
  ]);
  archive.manifest.rows.gardens = [];
  expect(() => decodeArchive(encodeArchive(archive).buffer)).toThrow('invalid garden data');
});
