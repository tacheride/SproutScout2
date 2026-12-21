import 'fake-indexeddb/auto';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applyEdits, db, newId, savePlantOverride, saveProfile } from '@sproutscout/local-db';
import { areaSchema, plantingSchema, journalEntrySchema, ulidSchema } from '@sproutscout/shared';
import {
  backupEstimate,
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
  vi.unstubAllGlobals();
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
  const archive = decodeArchive(await (await makeBackup()).arrayBuffer());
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
  const safety = vi.fn<(file: Blob) => void>();
  await restoreBackup(archive, safety);
  expect(safety).toHaveBeenCalledOnce();
  expect(
    decodeArchive(await safety.mock.calls[0]![0].arrayBuffer()).manifest.rows.gardens[0]?.name,
  ).toBe('Current');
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
  const bytes = new Uint8Array(await (await makeBackup()).arrayBuffer());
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
  const archive = decodeArchive(await (await makeBackup()).arrayBuffer());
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
  const archive = decodeArchive(await (await makeBackup()).arrayBuffer());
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

it('estimates preview-only photos and exports full JPEGs without retaining them', async () => {
  const garden = await startGarden('Original');
  await db.journal_entries.put(
    journalEntrySchema.parse({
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
    }),
  );
  const preview = Uint8Array.of(255, 216, 255, 3, 255, 217);
  await db.photoPreviews.put({ jpeg: preview.buffer, fullBytes: jpeg.byteLength }, photoId);
  const estimate = await backupEstimate();
  expect(estimate).toMatchObject({
    count: 1,
    localCount: 0,
    downloadBytes: jpeg.length,
    previewBytes: preview.length,
  });
  const safety = vi.fn();
  const empty = decodeArchive(
    encodeArchive({
      manifest: {
        format: 'sproutscout-garden',
        version: 1,
        createdAt: new Date().toISOString(),
        householdId: null,
        profile: null,
        rows: {
          gardens: [],
          areas: [],
          plantings: [],
          tasks: [],
          journal_entries: [],
          photos: [],
          plant_overrides: [],
        },
        weather: {},
        photoIds: [],
      },
      photos: new Map(),
    }).buffer,
  );
  await expect(restoreBackup(empty, safety)).rejects.toThrow('safety copy');
  expect(safety).not.toHaveBeenCalled();
  await expect(makeBackup()).rejects.toThrow('Sign in');
  await db.device_state.bulkPut([
    { key: 'sync', value: 'yes' },
    {
      key: 'syncBinding',
      value: JSON.stringify({ token: 'connected', householdId: garden.householdId }),
    },
  ]);
  const fetchPhoto = vi
    .fn()
    .mockResolvedValueOnce(new Response('offline', { status: 503 }))
    .mockResolvedValueOnce(
      new Response(jpeg, {
        headers: { 'Content-Type': 'image/jpeg', 'X-Sprout-Photo-Bytes': String(jpeg.length) },
      }),
    );
  vi.stubGlobal('fetch', fetchPhoto);
  await expect(makeBackup()).rejects.toThrow('download');
  const file = await makeBackup();
  expect(file.size).toBe(estimate.bytes);
  const bytes = await file.arrayBuffer();
  expect(unzipSync(new Uint8Array(bytes))['photos/' + photoId + '.jpg']).toEqual(jpeg);
  expect(new Uint8Array(decodeArchive(bytes).photos.get(photoId)!)).toEqual(jpeg);
  expect(await db.localPhotos.count()).toBe(0);
  const undo = await applyEdits([
    { table: 'journal_entries', id: photoId, patch: { deletedAt: garden.updatedAt } },
  ]);
  expect(await db.photoPreviews.count()).toBe(0);
  await applyEdits(undo);
  expect((await db.photoPreviews.get(photoId))?.fullBytes).toBe(jpeg.length);
});

it('restores five seasons of plantings and 250 distinct journal photos with their original links', async () => {
  const garden = await startGarden('Five seasons');
  const base = { createdAt: garden.createdAt, updatedAt: garden.updatedAt, deletedAt: null };
  const area = areaSchema.parse({
    ...base,
    id: newId(),
    gardenId: garden.id,
    kind: 'bed',
    name: 'North bed',
    shape: 'rect',
    widthCm: 120,
    heightCm: 240,
    diameterCm: null,
    pointsCm: null,
    xCm: 0,
    yCm: 0,
    rotationDeg: 0,
    sun: 'full',
    notes: null,
  });
  await db.areas.add(area);
  const crops = Array.from({ length: 50 }, (_, i) => {
    const year = 2022 + Math.floor(i / 10);
    return plantingSchema.parse({
      ...base,
      id: newId(),
      areaId: area.id,
      plantId: 'tomato',
      label: null,
      method: 'transplant',
      xCm: 20 + (i % 2) * 60,
      yCm: 20 + (Math.floor(i / 2) % 5) * 45,
      regionPointsCm: null,
      regionPattern: null,
      quantity: 1,
      spacingCmOverride: null,
      sowIndoorDate: null,
      sowDate: null,
      transplantDate: year + '-05-15',
      harvestStart: year + '-07-01',
      harvestEnd: year + '-09-01',
      removeDate: year + '-10-01',
      status: 'planned',
      successionGroupId: null,
      notes: null,
    });
  });
  await db.plantings.bulkAdd(crops);
  const entries = crops.flatMap((crop) =>
    Array.from({ length: 5 }, (_, day) =>
      journalEntrySchema.parse({
        ...base,
        id: newId(),
        gardenId: garden.id,
        areaId: area.id,
        plantingId: crop.id,
        date: crop.transplantDate!.slice(0, 4) + '-08-0' + (day + 1),
        text: 'Harvest',
        harvestWeightG: 100 + day,
        photoIds: [newId()],
      }),
    ),
  );
  const ids = entries.map((row) => row.photoIds[0]!);
  // Distinct synthetic JPEG payloads exercise the ZIP writer across many chunks.
  const photos = ids.map((_, i) => {
    const bytes = new Uint8Array(32768 + i).fill(i);
    bytes.set([255, 216, 255]);
    bytes.set([255, 217], bytes.length - 2);
    return bytes.buffer;
  });
  await db.journal_entries.bulkAdd(entries);
  await db.localPhotos.bulkAdd(photos, ids);
  const estimate = await backupEstimate();
  const file = await makeBackup();
  expect(file.size).toBe(estimate.bytes);
  const archive = decodeArchive(await file.arrayBuffer());
  await db.delete();
  await db.open();
  await restoreBackup(archive, vi.fn());
  expect(await db.plantings.bulkGet(crops.map((p) => p.id))).toEqual(crops);
  expect(await db.journal_entries.bulkGet(entries.map((e) => e.id))).toEqual(entries);
  const restored = await db.localPhotos.bulkGet(ids);
  expect(await db.localPhotos.count()).toBe(ids.length);
  photos.forEach((bytes, index) => {
    const actual = new Uint8Array(restored[index]!);
    expect(actual.length).toBe(bytes.byteLength);
    expect(
      new Uint8Array(bytes).every((value, i) => actual[i] === value),
      ids[index],
    ).toBe(true);
  });
  expect(await db.outbox.count()).toBe(0);
}, 15000);
