import { useRef, useState } from 'react';
import { Archive as ArchiveIcon } from 'lucide-react';
import { useHistory } from '../garden/history.js';
import { readLocal } from '../weather/local.js';
import { inspectBackup, makeBackup, restoreBackup, type Archive } from './archive.js';

const reminderKey = 'sproutscout.backup.lastDownload';
const month = 30 * 24 * 60 * 60 * 1000;
const dateLabel = (time: number) => new Date(time).toLocaleDateString();

function download(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const link = document.createElement('a');
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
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

export default function Backup() {
  const picker = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Archive>();
  const [lastDownload, setLastDownload] = useState(() => readLocal<number>(reminderKey));
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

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
      {lastDownload && <small>Last download started {dateLabel(lastDownload)}.</small>}
      {(!lastDownload || Date.now() - lastDownload >= month) && (
        <p>Download a backup to protect your garden if browser data is cleared.</p>
      )}
      <button
        type="button"
        disabled={busy}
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
                useHistory.setState({ past: [], future: [], notice: '', error: '' });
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
