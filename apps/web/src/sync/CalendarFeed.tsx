import { useState } from 'react';

async function calendarAddress(rotate: boolean) {
  const response = await fetch(rotate ? '/api/calendar/rotate' : '/api/calendar/feed', {
    method: rotate ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) throw new Error('Sign in again to manage your calendar link.');
  if (!response.ok) throw new Error('Could not reach your calendar feed. Try again.');
  const { path } = (await response.json()) as { path?: string };
  if (!path || !/^\/api\/ics\/[A-Za-z\d_-]{43}\.ics$/.test(path)) {
    throw new Error('The server did not return a calendar link.');
  }
  return new URL(path, location.origin).href;
}

export default function CalendarFeed() {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [manualAddress, setManualAddress] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function act(rotate: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    setManualAddress('');
    try {
      const address = await calendarAddress(rotate);
      setConfirm(false);
      try {
        await navigator.clipboard.writeText(address);
        setMessage(rotate ? 'New calendar link copied.' : 'Calendar link copied.');
      } catch {
        setManualAddress(address);
        setMessage(rotate ? 'New calendar link created.' : 'Select and copy the calendar link.');
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not load your calendar link.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h3>Calendar subscription</h3>
      <small>
        Subscribe by URL in your calendar app. Anyone with the link can see synced tasks and
        planting dates.
      </small>
      {confirm ? (
        <>
          <p>Rotating disables the current link. Update any subscriptions with the new link.</p>
          <div className="row">
            <button type="button" disabled={busy} onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button type="button" disabled={busy} onClick={() => void act(true)}>
              Rotate and copy
            </button>
          </div>
        </>
      ) : (
        <div className="row">
          <button type="button" disabled={busy} onClick={() => void act(false)}>
            Copy calendar link
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirm(true)}>
            Rotate link
          </button>
        </div>
      )}
      {message && <small role="status">{message}</small>}
      {manualAddress && (
        <label>
          Calendar link
          <input
            readOnly
            value={manualAddress}
            onFocus={(event) => event.currentTarget.select()}
            onClick={(event) => event.currentTarget.select()}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
