import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import sharp from 'sharp';
import pino from 'pino';
import { afterEach, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { createServerBackup, startBackupSchedule } from './backup.js';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';

const temporaryDirectories: string[] = [];
const logger = pino({ level: 'silent' });

async function makeDataDir() {
  const path = await mkdtemp(join(tmpdir(), 'sproutscout-backup-'));
  temporaryDirectories.push(path);
  return path;
}

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

it('restores a live SQLite backup, including account, sync history and photos, into a fresh app', async () => {
  const sourceDir = await makeDataDir();
  const restoredDir = await makeDataDir();
  const sourceConfig = loadConfig({ DATA_DIR: sourceDir, WEB_DIST_DIR: sourceDir });
  const restoredConfig = loadConfig({ DATA_DIR: restoredDir, WEB_DIST_DIR: restoredDir });
  const source = openDatabase(sourceConfig);
  const householdId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
  const profile = { name: 'Gardener', units: 'metric', theme: 'light' };
  const jpeg = new Uint8Array(
    await sharp({ create: { width: 850, height: 425, channels: 3, background: 'green' } })
      .jpeg()
      .toBuffer(),
  );
  let stored: ArrayBuffer, preview: ArrayBuffer;
  const photoPath = '/api/photos/01ARZ3NDEKTSV4RRFFQ69G5FAX';
  const timestamp = '2026-03-01T12:00:00.000Z';
  const operation = {
    id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
    deviceId: 'test-device',
    hlc: '1772366400000:000000:test-device',
    table: 'gardens',
    rowId: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
    kind: 'put',
    patch: {
      id: '01ARZ3NDEKTSV4RRFFQ69G5FAW',
      householdId,
      name: 'Saved garden',
      timezone: 'America/New_York',
      latitude: null,
      longitude: null,
      hardinessZone: null,
      lastSpringFrost: null,
      firstFallFrost: null,
      frostAlertThresholdC: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  };
  let cookie: string;
  let savedAccount: unknown;
  let savedHistory: unknown;
  try {
    const app = createApp(sourceConfig, logger, source.database);
    const registration = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'backup@example.test',
        password: 'the garden password',
        householdId,
        profile,
      }),
    });
    expect(registration.status).toBe(200);
    cookie = registration.headers.get('set-cookie')!.split(';')[0]!;
    const upload = await app.request(photoPath, {
      method: 'PUT',
      headers: { origin: 'http://localhost', 'content-type': 'image/jpeg', cookie },
      body: jpeg,
    });
    expect(upload.status).toBe(204);
    stored = await (await app.request(photoPath, { headers: { cookie } })).arrayBuffer();
    preview = await (
      await app.request(photoPath + '?size=thumbnail', { headers: { cookie } })
    ).arrayBuffer();
    const pushed = await app.request('/api/sync/push', {
      method: 'POST',
      headers: { origin: 'http://localhost', 'content-type': 'application/json', cookie },
      body: JSON.stringify({ deviceId: operation.deviceId, ops: [operation] }),
    });
    expect(await pushed.json()).toEqual({ accepted: [operation.id], rejected: [] });
    savedAccount = await (await app.request('/api/me', { headers: { cookie } })).json();
    savedHistory = await (
      await app.request('/api/sync/pull?cursor=0', { headers: { cookie } })
    ).json();
    expect(savedAccount).toMatchObject({ householdId, profile });
    expect(savedHistory).toMatchObject({ ops: [operation], nextCursor: 1, hasMore: false });

    const legacyPhotos = join(sourceConfig.DATA_DIR, 'photos', 'journal');
    await mkdir(legacyPhotos, { recursive: true });
    await writeFile(join(legacyPhotos, 'harvest.jpg'), jpeg);
    const backup = await createServerBackup(sourceConfig);
    expect((await readdir(backup)).sort()).toEqual(['photos', 'sproutscout.db']);
    await cp(backup, restoredConfig.DATA_DIR, { recursive: true });
  } finally {
    source.client.close();
  }

  const restored = openDatabase(restoredConfig);
  try {
    const app = createApp(restoredConfig, logger, restored.database);
    expect((await app.request('/healthz')).status).toBe(200);
    expect(await (await app.request('/api/me', { headers: { cookie } })).json()).toEqual(
      savedAccount,
    );
    const pulled = await app.request('/api/sync/pull?cursor=0', { headers: { cookie } });
    expect(await pulled.json()).toEqual(savedHistory);
    const photo = await app.request(photoPath, { headers: { cookie } });
    expect(photo.status).toBe(200);
    expect(await photo.arrayBuffer()).toEqual(stored);
    expect(
      await (
        await app.request(photoPath + '?size=thumbnail', { headers: { cookie } })
      ).arrayBuffer(),
    ).toEqual(preview);
    expect(
      await readFile(join(restoredConfig.DATA_DIR, 'photos', 'journal', 'harvest.jpg')),
    ).toEqual(Buffer.from(jpeg));
  } finally {
    restored.client.close();
  }
});

it('keeps the newest 14 completed backups and leaves other entries alone', async () => {
  const config = loadConfig({ DATA_DIR: await makeDataDir() });
  openDatabase(config).client.close();
  const root = join(config.DATA_DIR, 'backups');
  const existing = Array.from(
    { length: 14 },
    (_, i) => `backup-2000-01-${String(i + 1).padStart(2, '0')}T00-00-00.000Z-abcdef`,
  );
  const unrelated = ['.pending-work', 'old-rollback-tag'];
  for (const name of [...existing, ...unrelated]) {
    await mkdir(join(root, name), { recursive: true });
  }
  const backup = await createServerBackup(config);
  expect((await readdir(root)).sort()).toEqual(
    [...existing.slice(1), ...unrelated, basename(backup)].sort(),
  );
});

it('creates no finished backup when the source database is missing', async () => {
  const config = loadConfig({ DATA_DIR: await makeDataDir() });
  await expect(createServerBackup(config)).rejects.toThrow();
  expect(await readdir(config.DATA_DIR)).toEqual(['backups']);
  expect(await readdir(join(config.DATA_DIR, 'backups'))).toEqual([]);
});

it('runs at the configured local hour and awaits an in-progress backup on shutdown', async () => {
  const config = loadConfig({ DATA_DIR: await makeDataDir(), BACKUP_HOUR: '6' });
  openDatabase(config).client.close();
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(2026, 0, 12, 5, 59, 59));
  const stop = startBackupSchedule(config, logger);

  vi.advanceTimersByTime(999);
  expect(await readdir(config.DATA_DIR)).not.toContain('backups');
  vi.advanceTimersByTime(1);
  await stop();
  expect(await readdir(join(config.DATA_DIR, 'backups'))).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
});
