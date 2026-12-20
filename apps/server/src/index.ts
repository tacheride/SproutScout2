import { serve } from '@hono/node-server';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './database.js';
import { createLogger } from './logger.js';
import { startRecurringTaskSchedule } from './recurrence.js';

export function startServer(hostname = '0.0.0.0') {
  const config = loadConfig();
  const logger = createLogger(config);
  const { client, database, databasePath } = openDatabase(config);
  const app = createApp(config, logger, database);
  const stopRecurringTaskSchedule = startRecurringTaskSchedule(database, logger);
  const server = serve({ hostname, fetch: app.fetch, port: config.PORT }, (info) => {
    logger.info({ port: info.port, databasePath }, 'server listening');
  });
  let stopping = false;

  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    stopRecurringTaskSchedule();
    logger.info({ signal }, 'server shutting down');
    server.close(() => {
      client.close();
      logger.info('server stopped');
      process.exitCode = 0;
    });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return { server, shutdown };
}

const isMain =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) startServer();
