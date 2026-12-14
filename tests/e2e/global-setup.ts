import { resolve } from 'node:path';
import { build } from '../../apps/web/node_modules/vite/dist/node/index.js';
import { serve } from '../../apps/server/node_modules/@hono/node-server/dist/index.mjs';
import { createApp } from '../../apps/server/dist/app.js';
import { loadConfig } from '../../apps/server/dist/config.js';
import { createLogger } from '../../apps/server/dist/logger.js';

export default async function globalSetup() {
  const configFile = resolve(process.cwd(), 'apps/web/vite.config.ts');
  await build({ configFile, root: process.cwd() });
  const config = loadConfig({ ...process.env, WEB_DIST_DIR: resolve('apps/web/dist') });
  const app = createApp(config, createLogger({ ...config, LOG_LEVEL: 'silent' }));
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 4173 });
  await new Promise<void>((resolveReady, reject) => {
    server.once('listening', resolveReady);
    server.once('error', reject);
  });
  return async () => {
    await new Promise<void>((resolveClose, reject) =>
      server.close((error) => (error ? reject(error) : resolveClose())),
    );
  };
}
