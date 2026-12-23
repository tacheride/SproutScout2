import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { ServerConfig } from './config.js';
import { schema } from './schema.js';

export function openDatabase(config: ServerConfig): {
  client: BetterSqlite3.Database;
  database: BetterSQLite3Database<typeof schema>;
  databasePath: string;
} {
  mkdirSync(config.DATA_DIR, { recursive: true });
  const databasePath = resolve(config.DATA_DIR, 'sproutscout.db');
  const client = new BetterSqlite3(databasePath);
  client.pragma('journal_mode = WAL');
  client.pragma('foreign_keys = ON');
  const database = drizzle(client, { schema });
  migrate(database, { migrationsFolder: config.MIGRATIONS_DIR });
  return { client, database, databasePath };
}

export type Database = ReturnType<typeof openDatabase>['database'];
