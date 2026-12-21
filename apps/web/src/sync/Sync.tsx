import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Cloud, RefreshCw } from 'lucide-react';
import CalendarFeed from './CalendarFeed.js';
import { useHousehold, useSyncState, useProfile, useSyncedRows } from '@sproutscout/local-db';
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
  const { status, last, message, live } = useStatus();
  const [action, setAction] = useState<'register' | 'login' | 'join'>();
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
  const joining = action === 'join';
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
          {status === 'synced' && (
            <small>{live ? 'Live updates connected' : 'Checking periodically for updates'}</small>
          )}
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
          <HouseholdSettings />
          <CalendarFeed />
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
              {!garden && !state.linked && (
                <button onClick={() => setAction('join')}>Join household</button>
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
              connect(
                register,
                String(form.get('email')),
                String(form.get('password')),
                profile,
                joining
                  ? {
                      displayName: String(form.get('displayName')),
                      inviteCode: String(form.get('inviteCode')),
                    }
                  : undefined,
              ),
            );
          }}
        >
          <p>
            {register
              ? 'Create the owner account on this server. This uploads your garden, tasks, plant edits, journal and photos. Use the same account on your other devices.'
              : joining
                ? 'Create your own account to share the household garden.'
                : 'Use your account for this server. An interrupted first upload will resume if the server is empty. Separate gardens will not be merged.'}
          </p>
          {location.protocol === 'http:' && (
            <small>
              This address uses HTTP. Only connect on a trusted network. Use HTTPS for an encrypted
              connection.
            </small>
          )}
          {joining && (
            <>
              <label>
                Display name
                <input required name="displayName" maxLength={120} autoComplete="name" />
              </label>
              <label>
                Invite code
                <input
                  required
                  name="inviteCode"
                  minLength={8}
                  maxLength={8}
                  autoCapitalize="characters"
                  autoComplete="off"
                />
              </label>
            </>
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
              autoComplete={register || joining ? 'new-password' : 'current-password'}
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
              {register ? 'Create account & sync' : joining ? 'Join & sync' : 'Sign in'}
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function HouseholdSettings() {
  const household = useHousehold();
  const owner = household?.members.find((m) => m.id === household.userId)?.role === 'owner';
  const [code, setCode] = useState<string | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    void fetch('/api/household/members', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!controller.signal.aborted) setCode(result.inviteCode);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Reconnect and reopen More to load the invitation.');
      });
    return () => controller.abort();
  }, [owner]);
  async function rotate() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/household/invite/rotate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) throw Error();
      setCode((await response.json()).inviteCode);
      setConfirm(false);
    } catch {
      setError('Could not confirm the new code. Reopen More before sharing an invitation.');
    } finally {
      setBusy(false);
    }
  }
  if (!household) return null;
  return (
    <div className="sync-form">
      <h3>Household</h3>
      {household.members.map((m) => (
        <div key={m.id}>
          {m.displayName}
          {m.id === household.userId ? ' (you)' : ''} · {m.role === 'owner' ? 'Owner' : 'Member'}
        </div>
      ))}
      {owner && code !== undefined && (
        <>
          {code && (
            <label>
              Invite code
              <input value={code} readOnly onFocus={(e) => e.currentTarget.select()} />
            </label>
          )}
          <small>
            Anyone with this code can join and edit your garden, including journal entries and
            photos. Share it privately.
          </small>
          {confirm ? (
            <>
              <p>Replace the code? Existing members keep access.</p>
              <div className="row">
                <button disabled={busy} onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button disabled={busy} onClick={() => void rotate()}>
                  Replace code
                </button>
              </div>
            </>
          ) : (
            <button disabled={busy} onClick={() => (code ? setConfirm(true) : void rotate())}>
              {code ? 'Rotate invite code' : 'Create invite code'}
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
