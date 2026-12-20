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
  const { database, client } = openDatabase(config);
  const app = createApp(config, createLogger(config), database);
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port });
  async function cleanup() {
    client.close();
    await rm(dataDir, { recursive: true, force: true });
  }
  try {
    await new Promise<void>((resolveReady, reject) => {
      server.once('listening', resolveReady);
      server.once('error', reject);
    });
  } catch (error) {
    await cleanup();
    throw error;
  }
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Expected an HTTP port.');
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      try {
        await new Promise<void>((resolveClose, reject) =>
          server.close((error) => (error ? reject(error) : resolveClose())),
        );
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
