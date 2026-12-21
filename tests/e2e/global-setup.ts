import { createServerBackup } from '../../apps/server/dist/backup.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from '../../apps/web/node_modules/vite/dist/node/index.js';
import { serve } from '../../apps/server/node_modules/@hono/node-server/dist/index.mjs';
import { createApp } from '../../apps/server/dist/app.js';
import { loadConfig } from '../../apps/server/dist/config.js';
import { openDatabase } from '../../apps/server/dist/database.js';
import { createLogger } from '../../apps/server/dist/logger.js';

export async function startTestServer(port: number) {
  const dataDir = await mkdtemp(join(tmpdir(), 'sproutscout-e2e-'));
  const config = loadConfig({
    ...process.env,
    DATA_DIR: dataDir,
    WEB_DIST_DIR: resolve('apps/web/dist'),
    LOG_LEVEL: 'silent',
  });
  async function listen(listenPort: number, configForDatabase = config) {
    const { database, client } = openDatabase(configForDatabase);
    const streams = new AbortController();
    const app = createApp(config, createLogger(config), database, streams.signal);
    const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: listenPort });
    try {
      await new Promise<void>((ready, reject) => {
        server.once('listening', ready);
        server.once('error', reject);
      });
    } catch (error) {
      client.close();
      throw error;
    }
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Expected an HTTP port.');
    return {
      port: address.port,
      stop: async () => {
        streams.abort();
        try {
          await new Promise<void>((done, reject) =>
            server.close((error) => (error ? reject(error) : done())),
          );
        } finally {
          client.close();
        }
      },
    };
  }
  const cleanup = () => rm(dataDir, { recursive: true, force: true });
  let active = await listen(port).catch(async (error) => {
    await cleanup();
    throw error;
  });
  return {
    url: 'http://127.0.0.1:' + active.port,
    useBackup: async () => {
      const backup = await createServerBackup(config);
      await active.stop();
      active = await listen(active.port, { ...config, DATA_DIR: backup });
    },
    restart: async () => {
      await active.stop();
      active = await listen(active.port);
    },
    close: async () => {
      try {
        await active.stop();
      } finally {
        await cleanup();
      }
    },
  };
}

export default async function globalSetup() {
  const configFile = resolve(process.cwd(), 'apps/web/vite.config.ts');
  await build({ configFile, root: process.cwd() });
  return (await startTestServer(4173)).close;
}
