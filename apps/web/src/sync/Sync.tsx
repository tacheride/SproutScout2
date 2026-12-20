import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Cloud, RefreshCw } from 'lucide-react';
import { useSyncState, useProfile, useSyncedRows } from '@sproutscout/local-db';
import { connect, disconnect, runSync, syncNow, useStatus } from './engine.js';
import './sync.css';

export function SyncRunner() {
  const state = useSyncState();
  const { status } = useStatus();
  useEffect(() => {
    if (state?.enabled) return runSync();
    return undefined;
  }, [state?.enabled]);
  useEffect(() => {
    if (!state?.enabled || !state.pending) return;
    const timer = setTimeout(() => void syncNow(), 900);
    return () => clearTimeout(timer);
  }, [state?.enabled, state?.pending]);
  if (!state?.enabled || status !== 'attention') return null;
  return (
    <Link to="/more" hash="sync" className="sync-notice">
      Sync needs attention · Check settings
    </Link>
  );
}

export default function Sync() {
  const state = useSyncState();
  const profile = useProfile();
  const gardens = useSyncedRows('gardens');
  const { status, last, message } = useStatus();
  const [action, setAction] = useState<'register' | 'login'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const garden = gardens?.find((g) => !g.deletedAt);
  async function perform(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
      setAction(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }
  if (!state || !gardens || profile === undefined) return null;
  const register = action === 'register';
  return (
    <section className="garden-form sync-section" id="sync">
      <h2 className="row">
        <Cloud />
        Device sync
      </h2>
      {state.enabled ? (
        <>
          <strong role="status">
            {status === 'offline'
              ? 'Offline · changes queued'
              : status === 'attention'
                ? 'Sync needs attention'
                : status === 'syncing'
                  ? 'Syncing…'
                  : state.pending
                    ? 'Changes waiting'
                    : last
                      ? 'Synced at ' + last.toLocaleTimeString()
                      : 'Connecting…'}
          </strong>
          {message && <p>{message}</p>}
          <small>
            Local edits stay on this device when you sign out. Anyone using this browser can still
            open the garden.
          </small>
          <div className="row">
            <button disabled={busy || status === 'syncing'} onClick={() => void perform(syncNow)}>
              <RefreshCw />
              Sync now
            </button>
            <button disabled={busy} onClick={() => void perform(disconnect)}>
              Sign out
            </button>
          </div>
          {status === 'attention' && !action && (
            <button onClick={() => setAction('login')}>Sign in again</button>
          )}
        </>
      ) : (
        <>
          <p>
            {state.linked
              ? 'Signed out. Sign back in to send any local edits.'
              : garden
                ? 'Connect this garden to your own SproutScout server. Download a backup first.'
                : 'Already have a synced garden? Sign in before creating a new garden on this device.'}
          </p>
          {!action && (
            <div className="row">
              {garden && !state.linked && (
                <button onClick={() => setAction('register')}>Set up sync</button>
              )}
              <button onClick={() => setAction('login')}>Sign in to sync</button>
            </div>
          )}
        </>
      )}
      {action && (
        <form
          className="sync-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void perform(() =>
              connect(register, String(form.get('email')), String(form.get('password')), profile),
            );
          }}
        >
          <p>
            {register
              ? 'Create the owner account on this server. This uploads your garden, tasks, plant edits, journal and photos. Use the same account on your other devices.'
              : 'Use the owner account for this server. An interrupted first upload will resume if the server is empty. Separate gardens will not be merged.'}
          </p>
          {location.protocol === 'http:' && (
            <small>
              This address uses HTTP. Only connect on a trusted network. Use HTTPS for an encrypted
              connection.
            </small>
          )}
          <label>
            Email
            <input required name="email" type="email" autoComplete="username" maxLength={254} />
          </label>
          <label>
            Password
            <input
              required
              name="password"
              type="password"
              minLength={12}
              maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'}
            />
          </label>
          <small>Use at least 12 characters. Keep the password somewhere safe.</small>
          <div className="row">
            <button
              disabled={busy}
              type="button"
              onClick={() => {
                setAction(undefined);
                setError('');
              }}
            >
              Cancel
            </button>
            <button disabled={busy} className="primary">
              {register ? 'Create account & sync' : 'Sign in'}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
