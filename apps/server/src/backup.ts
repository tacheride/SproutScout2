import { randomUUID } from 'node:crypto';
import { historyKey } from './sync-history.js';
import { cp, lstat, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type { Logger } from 'pino';
import type { ServerConfig } from './config.js';

type BackupConfig = Pick<ServerConfig, 'DATA_DIR' | 'BACKUP_RETENTION'>;
const databaseFile = 'sproutscout.db';
const backupName = /^backup-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-zA-Z0-9]{6}$/;

async function copyPhotos(dataDir: string, destination: string) {
  const photos = join(dataDir, 'photos');
  const entry = await lstat(photos).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!entry) return;
  if (!entry.isDirectory()) throw new Error('The photos path must be a directory.');
  await cp(photos, join(destination, 'photos'), { recursive: true, verbatimSymlinks: true });
}

export async function createServerBackup(config: BackupConfig): Promise<string> {
  const dataDir = resolve(config.DATA_DIR);
  const backupsDir = join(dataDir, 'backups');
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  await mkdir(backupsDir, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(backupsDir, `.pending-${timestamp}-`));
  const destination = join(backupsDir, basename(staging).replace(/^\.pending-/, 'backup-'));

  try {
    const backupPath = join(staging, databaseFile);
    const source = new BetterSqlite3(join(dataDir, databaseFile), {
      readonly: true,
      fileMustExist: true,
    });
    try {
      await source.backup(backupPath);
    } finally {
      source.close();
    }

    const backup = new BetterSqlite3(backupPath, { fileMustExist: true });
    try {
      backup.pragma('journal_mode = DELETE');
      // Only the snapshot changes identity. Running devices keep syncing normally.
      backup
        .prepare('INSERT OR REPLACE INTO settings (key,value,updated_at) VALUES (?,?,?)')
        .run(historyKey, JSON.stringify(randomUUID()), new Date().toISOString());
      if (backup.pragma('integrity_check', { simple: true }) !== 'ok') {
        throw new Error('SQLite backup failed its integrity check.');
      }
    } finally {
      backup.close();
    }

    await copyPhotos(dataDir, staging);
    await rename(staging, destination);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  const entries = await readdir(backupsDir, { withFileTypes: true });
  const backups = entries
    .filter((entry) => entry.isDirectory() && backupName.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .reverse();
  for (const name of backups.slice(config.BACKUP_RETENTION)) {
    await rm(join(backupsDir, name), { recursive: true, force: true });
  }
  return destination;
}

export function startBackupSchedule(config: ServerConfig, logger: Logger) {
  let timer: NodeJS.Timeout;
  let running = Promise.resolve();
  let stopped = false;

  const schedule = () => {
    const now = new Date();
    const next = new Date(now);
    next.setHours(config.BACKUP_HOUR, 0, 0, 0);
    if (next <= now) {
      next.setDate(next.getDate() + 1);
      next.setHours(config.BACKUP_HOUR, 0, 0, 0);
    }
    timer = setTimeout(() => {
      running = createServerBackup(config)
        .then((backupPath) => logger.info({ backupPath }, 'server backup saved'))
        .catch((error) => logger.error({ err: error }, 'server backup failed'))
        .then(() => {
          if (!stopped) schedule();
        });
    }, next.getTime() - now.getTime());
    timer.unref();
  };
  schedule();

  return () => {
    stopped = true;
    clearTimeout(timer);
    return running;
  };
}
