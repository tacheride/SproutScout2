import type { GardenBlocks, GrowingSettings } from '@sproutscout/shared';
import { eq } from 'drizzle-orm';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';
import { isSecureRequest } from './request-security.js';
import { areas, plantings } from './schema.js';

const temporaryDirectories: string[] = [];

async function makeTempDirectory() {
  const path = await mkdtemp(join(tmpdir(), 'sproutscout-'));
  temporaryDirectories.push(path);
  return path;
}

async function previousMigrationsFolder(config: ReturnType<typeof loadConfig>, nextIndex: number) {
  const previousMigrations = join(config.DATA_DIR, 'previous-migrations');
  await mkdir(join(previousMigrations, 'meta'), { recursive: true });
  const journal = JSON.parse(
    await readFile(join(config.MIGRATIONS_DIR, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: { idx: number; tag: string }[] };
  journal.entries = journal.entries.filter(({ idx }) => idx < nextIndex);
  await writeFile(join(previousMigrations, 'meta', '_journal.json'), JSON.stringify(journal));
  for (const { tag } of journal.entries) {
    await writeFile(
      join(previousMigrations, `${tag}.sql`),
      await readFile(join(config.MIGRATIONS_DIR, `${tag}.sql`)),
    );
  }
  return previousMigrations;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('server setup', () => {
  it('creates the database under DATA_DIR and applies migrations idempotently', async () => {
    const dataDir = await makeTempDirectory();
    const config = loadConfig({ DATA_DIR: dataDir });
    const first = openDatabase(config);
    expect(first.databasePath).toBe(join(dataDir, 'sproutscout.db'));
    expect(
      first.client
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all(),
    ).toHaveLength(17);
    first.client.close();

    const second = openDatabase(config);
    expect(
      second.client
        .prepare("SELECT name FROM pragma_table_info('areas') WHERE name='bed_type'")
        .get(),
    ).toEqual({ name: 'bed_type' });
    expect(
      second.client
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all(),
    ).toHaveLength(17);
    const insert = second.client.prepare(
      "INSERT INTO tasks(id,created_at,updated_at,garden_id,planting_id,type,title,due_date,source,rule_key,user_edited) VALUES (?, 'now','now','garden',?,'water','Water','2026-04-01',?,'water-1',0)",
    );
    insert.run('first', 'a', 'generated');
    expect(() => insert.run('duplicate', 'a', 'generated')).toThrow(/UNIQUE/);
    insert.run('manual', 'a', 'manual');
    insert.run('different', 'b', 'generated');
    second.client.exec("UPDATE tasks SET deleted_at='now' WHERE id='first'");
    insert.run('replacement', 'a', 'generated');
    second.client.close();
    await expect(readFile(join(dataDir, 'sproutscout.db'))).resolves.toBeInstanceOf(Buffer);
  });

  it('preserves existing plantings when adding nullable growing settings', async () => {
    const dataDir = await makeTempDirectory();
    const config = loadConfig({ DATA_DIR: dataDir });
    const previousMigrations = await previousMigrationsFolder(config, 3);

    const before = openDatabase({ ...config, MIGRATIONS_DIR: previousMigrations });
    try {
      before.client.exec(`
        INSERT INTO plantings(id,created_at,updated_at,area_id,plant_id,method,x_cm,y_cm,quantity,status)
        VALUES ('legacy','now','now','area','tomato','transplant',10,20,1,'planned')
      `);
    } finally {
      before.client.close();
    }

    const after = openDatabase(config);
    try {
      const legacy = eq(plantings.id, 'legacy');
      expect(after.database.select().from(plantings).where(legacy).get()).toMatchObject({
        plantId: 'tomato',
        growing: null,
      });

      const growing: GrowingSettings = {
        mode: 'buy',
        dates: { plant: '2026-05-15' },
        skipped: ['harden_off'],
        extra: [{ title: 'Check ties', date: '2026-06-01' }],
        seedLead: null,
      };
      after.database.update(plantings).set({ growing }).where(legacy).run();
      expect(after.database.select({ growing: plantings.growing }).from(plantings).get()).toEqual({
        growing,
      });
    } finally {
      after.client.close();
    }
  });

  it('preserves existing areas and round trips block settings after migration', async () => {
    const config = loadConfig({ DATA_DIR: await makeTempDirectory() });
    const previousMigrations = await previousMigrationsFolder(config, 4);
    const before = openDatabase({ ...config, MIGRATIONS_DIR: previousMigrations });
    try {
      before.client.exec(`
        INSERT INTO areas(id,created_at,updated_at,garden_id,kind,name,shape,width_cm,height_cm,x_cm,y_cm,rotation_deg,sun)
        VALUES ('legacy','now','now','garden','bed','North bed','rect',120,240,0,0,0,'full')
      `);
    } finally {
      before.client.close();
    }

    const after = openDatabase(config);
    try {
      const legacy = eq(areas.id, 'legacy');
      expect(after.database.select().from(areas).where(legacy).get()).toMatchObject({
        name: 'North bed',
        blocks: null,
      });
      const blocks: GardenBlocks = { widths: [1, 2], seasons: { '2027': [null, null] } };
      after.database.update(areas).set({ blocks }).where(legacy).run();
      expect(
        after.database.select({ blocks: areas.blocks }).from(areas).where(legacy).get(),
      ).toEqual({
        blocks,
      });
    } finally {
      after.client.close();
    }
  });

  it('validates environment settings', () => {
    expect(loadConfig({ PORT: '8080', DATA_DIR: 'garden-data', LOG_LEVEL: 'debug' })).toMatchObject(
      {
        PORT: 8080,
        DATA_DIR: 'garden-data',
        LOG_LEVEL: 'debug',
        TRUST_PROXY: false,
      },
    );
    expect(loadConfig({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
    expect(() => loadConfig({ PORT: '0' })).toThrow(/Invalid server configuration/);
  });

  it('trusts the forwarded HTTPS scheme only when configured', () => {
    const forwardedHttps = new Request('http://garden.local/healthz', {
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(isSecureRequest(forwardedHttps, false)).toBe(false);
    expect(isSecureRequest(forwardedHttps, true)).toBe(true);
    expect(isSecureRequest(new Request('https://garden.local/healthz'), false)).toBe(true);
  });

  it('serves the health check and SPA fallback with cache policy', async () => {
    const root = await makeTempDirectory();
    await mkdir(join(root, 'assets'), { recursive: true });
    await writeFile(join(root, 'index.html'), '<main>Garden app</main>');
    await writeFile(join(root, 'assets', 'app-a1b2c3d4e5.js'), 'export {};');
    const config = loadConfig({ DATA_DIR: root, WEB_DIST_DIR: root });
    const app = createApp(config, pino({ level: 'silent' }));

    const health = await app.request('/healthz');
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: 'ok' });

    const route = await app.request('/garden/planner');
    expect(route.status).toBe(200);
    expect(await route.text()).toContain('Garden app');
    expect(route.headers.get('cache-control')).toBe('no-cache');

    const asset = await app.request('/assets/app-a1b2c3d4e5.js');
    expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });
});
