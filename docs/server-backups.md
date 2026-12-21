# Server backups and restore

The server takes an online SQLite backup every night at `BACKUP_HOUR` (03:00 by default), using its local time. The standard Docker image uses UTC. Set `BACKUP_HOUR` to an hour from 0 to 23 in the Compose `.env` file or the environment of a standalone server. A server that is stopped at that hour can be backed up on demand.

## Take a backup on demand

With Docker Compose, run this from the deployment directory while the service is running.

```sh
docker compose exec -T sproutscout node /app/server/dist/backup-cli.js
```

From a source checkout with dependencies installed, use `pnpm backup` and set `DATA_DIR` to the absolute path of the running server's data directory. In PowerShell, run these commands for the default repository data directory.

```powershell
$env:DATA_DIR = Join-Path (Get-Location).Path 'data'
pnpm backup
```

Each successful run prints the path to a dated directory under `DATA_DIR/backups`. It contains `sproutscout.db` and a copy of `DATA_DIR/photos` when that directory exists. SQLite's online backup includes committed writes from the live write-ahead log, synced garden data, JPEGs stored in SQLite, accounts and sessions. It verifies the copy with `PRAGMA integrity_check` before publishing the directory. If you maintain files directly in `photos`, pause those filesystem edits during the backup so all the files are copied together.

The nightly job logs the saved path or the reason a run failed. Both the CLI and the nightly job retain the newest `BACKUP_RETENTION` snapshots, 14 by default. Copy completed backup directories to separate storage for recovery from a failed disk, and restrict access because they contain private data and session records. Keep the mounted catalog and deployment configuration separately. Use browser ZIPs for browser-only gardens, preferences and unsent changes. [Garden backup, restore and device sync](backup-restore.md)

## Restore a backup

1. Choose a completed `backup-…` directory. Copy its `sproutscout.db` and its `photos/` directory, if present, to the root of a fresh empty data directory. Keep the backup directory intact. SQLite creates fresh journal files on startup.
2. Start the same SproutScout revision against the copied data. For a standalone server, point `DATA_DIR` at the fresh directory. For Compose, mount the fresh directory at `/data` in place of the usual data bind mount. To inspect the restore alongside the current app, use a separate Compose project and a free port bound to `127.0.0.1`. Ensure the app's runtime user can write to the restored directory.
3. Confirm `/healthz` returns `{"status":"ok"}`. Use a fresh browser profile and sign in with the account from the snapshot. Check a garden, its synced records, and a journal photo. Take care to use the intended restored server address.
4. To switch the active installation to the restored copy, first save a browser ZIP from each existing device, then stop the active server. Keep its data directory and backups available for rollback. Point the active installation at the verified restore and start it. Open the restored server with fresh browser profiles. An existing sync profile may have accepted changes newer than the backup. Current clients pause on a history mismatch and display **Recovery needed**. Older clients may miss changes, so close them before switching servers. Keep the browser ZIPs to recover edits made after the snapshot.

### How restore detection works

Each server backup created by SproutScout receives a new sync history identifier in the copy only. The running server retains its identifier across normal restarts. Updated browsers store the identifier and an operation number and ID per household. The server checks these before accepting queued changes. A raw SQLite copy can share its original identifier, so the browser also checks that its saved operation still exists at that position. A browser upgrading with only a numeric cursor can detect a missing position, but cannot verify a reused position until its first successful checkpoint. Use fresh profiles for an intentional restore.
