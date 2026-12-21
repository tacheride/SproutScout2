import { db, useSyncEnabled } from '@sproutscout/local-db';
import { syncNow, useStatus } from '../sync/engine.js';
import { useEffect, useRef, useState } from 'react';
import { Archive as ArchiveIcon } from 'lucide-react';
import { useHistory } from '../garden/history.js';
import { readLocal } from '../weather/local.js';
import {
  backupEstimate,
  inspectBackup,
  makeBackup,
  restoreBackup,
  type Archive,
} from './archive.js';

const reminderKey = 'sproutscout.backup.lastDownload';
const month = 30 * 24 * 60 * 60 * 1000;
const dateLabel = (time: number) => new Date(time).toLocaleDateString();

function download(bytes: Blob, name: string) {
  const link = document.createElement('a');
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const url = URL.createObjectURL(bytes);
  link.href = url;
  link.download = `sproutscout-${name}-${timestamp}.zip`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return Math.ceil(bytes / 1024) + ' KiB';
  return (bytes / 1048576).toFixed(1) + ' MiB';
}

export default function Backup() {
  const picker = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Archive>();
  const [lastDownload, setLastDownload] = useState(() => readLocal<number>(reminderKey));
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const synced = useSyncEnabled();
  const lastSync = useStatus((s) => s.last);
  const syncStatus = useStatus((s) => s.status);
  const [offline, setOffline] = useState(false);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof backupEstimate>>>();
  const [estimateError, setEstimateError] = useState(false);
  useEffect(() => {
    if (busy || syncStatus === 'syncing') return;
    let active = true;
    void Promise.all([backupEstimate(), db.device_state.get('offlinePhotos')])
      .then(([estimate, keep]) => {
        if (active) {
          setStats(estimate);
          setOffline(!!keep);
          setEstimateError(false);
        }
      })
      .catch(() => {
        if (active) {
          setStats(undefined);
          setEstimateError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [lastSync, busy, synced, syncStatus]);

  async function run(action: () => Promise<void>, fallback: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error && failure.constructor === Error ? failure.message : fallback,
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function dismissPreview() {
    setPreview(undefined);
    if (picker.current) picker.current.value = '';
  }

  const rows = preview?.manifest.rows;
  return (
    <section className="garden-form" aria-labelledby="backup-title">
      <h2 className="row" id="backup-title">
        <ArchiveIcon /> Garden backup
      </h2>
      <p>Keep a copy of this browser’s garden, settings, journal and photos.</p>
      <small>
        Backups may contain private notes, photos and location settings. Store them somewhere you
        trust.
      </small>
      {stats && (
        <div className="photo-storage">
          <strong>Estimated backup · {size(stats.bytes)}</strong>
          <p>
            {stats.localCount} of {stats.count} full photos saved here ({size(stats.localBytes)}).
            Previews use {size(stats.previewBytes)}.
          </p>
          {stats.downloadBytes > 0 && (
            <p>
              {synced
                ? 'The backup will download ' +
                  size(stats.downloadBytes) +
                  ' of full photos. Stay connected.'
                : 'Sign in to garden sync to include your full photos.'}
            </p>
          )}
          {stats.tooLarge && (
            <p role="alert">
              This garden exceeds the ZIP limits of 512 MiB, 9,999 photos or 16 MiB per file. Keep a
              server backup and protect any unsynced work.
            </p>
          )}
        </div>
      )}
      {estimateError && <p>Backup estimate unavailable. Check your garden and photo sync.</p>}
      {synced && (
        <>
          <label className="row">
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={offline}
              disabled={busy}
              onChange={(event) => {
                const enabled = event.target.checked;
                setOffline(enabled);
                void run(async () => {
                  try {
                    if (enabled) await db.device_state.put({ key: 'offlinePhotos', value: 'yes' });
                    else await db.device_state.delete('offlinePhotos');
                  } catch (error) {
                    setOffline(!enabled);
                    throw error;
                  }
                  if (enabled) void syncNow();
                }, 'Could not change offline photo storage.');
              }}
            />
            Keep full photos offline on this device
          </label>
          <small>
            Sync downloads full photos while this is on. Turning it off keeps existing copies.
          </small>
        </>
      )}
      {lastDownload && <small>Last download started {dateLabel(lastDownload)}.</small>}
      {(!lastDownload || Date.now() - lastDownload >= month) && (
        <p>Download a backup to protect your garden if browser data is cleared.</p>
      )}
      <button
        type="button"
        disabled={busy || stats?.tooLarge}
        onClick={() =>
          void run(async () => {
            download(await makeBackup(), 'garden');
            const now = Date.now();
            setLastDownload(now);
            try {
              localStorage.setItem(reminderKey, JSON.stringify(now));
            } catch {
              // The download already started.
            }
            setStatus('Garden backup download started.');
          }, 'Could not create a garden backup. Check browser storage and try again.')
        }
      >
        Download garden backup
      </button>
      <label>
        Garden backup file
        <input
          ref={picker}
          type="file"
          accept=".zip,application/zip"
          disabled={busy}
          onChange={(event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            setPreview(undefined);
            if (file)
              void run(async () => {
                try {
                  setPreview(await inspectBackup(file));
                } catch (failure) {
                  input.value = '';
                  throw failure;
                }
              }, 'Choose a valid SproutScout ZIP backup.');
          }}
        />
      </label>
      {preview && rows && (
        <>
          <h3>Restore preview</h3>
          <p>Backup from {dateLabel(Date.parse(preview.manifest.createdAt))}.</p>
          <p>
            {rows.gardens
              .filter((row) => !row.deletedAt)
              .map((row) => row.name)
              .join(', ') || 'No active gardens'}
          </p>
          <ul>
            {(
              [
                ['areas', 'growing areas'],
                ['plantings', 'plantings'],
                ['tasks', 'tasks'],
                ['plant_overrides', 'plant care overrides'],
                ['journal_entries', 'journal entries'],
              ] as const
            ).map(([key, label]) => (
              <li key={key}>
                {rows[key].filter((row) => !row.deletedAt).length} {label}
              </li>
            ))}
            <li>
              {preview.photos.size} photo {preview.photos.size === 1 ? 'file' : 'files'}
            </li>
          </ul>
          <p>
            Replacing the garden will download a safety copy of this browser’s current data first.
            Disconnect garden sync on this device before restoring.
          </p>
          {Object.values(preview.manifest.weather).some(({ source }) => source === 'live') && (
            <p>Live forecasts will be off until you enable them in Weather &amp; frost.</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              dismissPreview();
              setError('');
            }}
          >
            Cancel restore
          </button>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await restoreBackup(preview, (bytes) => download(bytes, 'before-restore'));
                useHistory.setState({ past: [], future: [], notice: '', error: '', blocked: null });
                dismissPreview();
                setStatus('Garden restored. The safety backup download started.');
              }, 'Could not replace the garden. Check browser storage and try again.')
            }
          >
            Replace garden
          </button>
        </>
      )}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
