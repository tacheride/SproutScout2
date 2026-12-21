import {
  stagePage,
  stagePhotos,
  commitPull,
  discardPull,
  type PullPage,
} from '@sproutscout/local-db/pull';
import {
  binding,
  refreshHousehold,
  rememberHistory,
  link,
  unlink,
  newId,
  acknowledge,
  queuedPhotoIds,
  db,
  getDeviceId,
  type Account,
  type Binding,
  type Profile,
} from '@sproutscout/local-db';
import type { Op } from '@sproutscout/shared';
import { create } from 'zustand';
import { fetchPhoto, fullPhoto, missingPhotos } from '../journal/photos.js';
import { currentPushSubscription } from '../notifications/device.js';

type State = {
  status: 'recovery' | 'idle' | 'syncing' | 'synced' | 'offline' | 'attention';
  message: string;
  last?: Date;
  live?: boolean;
};
export const useStatus = create<State>(() => ({ status: 'idle', message: '' }));
const set = useStatus.setState;
let running: Promise<void> | undefined;
let paused = false;
let failures = 0;
let retrySoon = false;

class HistoryChanged extends Error {
  constructor() {
    super('The server history changed. Sync is paused to protect this garden.');
  }
}
function checkpoint(session: Binding) {
  return {
    'X-Sprout-Cursor': String(session.cursor),
    ...(session.history ? { 'X-Sprout-History': session.history } : {}),
  };
}
function marker(response: Response, session: Binding) {
  const value = response.headers.get('X-Sprout-History');
  if (!value && session.history) throw new HistoryChanged();
  return value ?? undefined;
}
async function request(path: string, init?: RequestInit) {
  const result = await fetch('/api/' + path, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    ...init,
  });
  if (result.status === 412) throw new HistoryChanged();
  if (!result.ok) {
    const message: Record<number, string> = {
      401: 'Sign in again. Check your email and password.',
      409: path.startsWith('photos/')
        ? 'A different photo already uses this ID. Download a backup before resolving it.'
        : 'This server already has a garden owner. Sign in with the existing account.',
      403:
        path === 'auth/register'
          ? 'Check your invitation, email and local network.'
          : 'This connection was refused. Check the server address and trusted network.',
      429: 'Too many sign-in attempts. Try again in 15 minutes.',
      413: 'The change exceeds the server upload limit.',
    };
    throw Error(
      message[result.status] ??
        'The server could not complete the request. Check your connection and try again.',
    );
  }
  return result;
}
const post = (path: string, data: unknown) =>
  request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
async function checkActive(session: Binding) {
  if (paused || (await binding())?.token !== session.token) throw Error('Sync stopped.');
}

async function push(session: Binding) {
  const deviceId = await getDeviceId();
  for (;;) {
    await checkActive(session);
    const pending = await db.outbox.orderBy('hlc').limit(250).toArray();
    if (!pending.length) break;
    let size = 0;
    const ops: Op[] = [];
    for (const op of pending) {
      const bytes = new TextEncoder().encode(JSON.stringify(op)).length + 1;
      if (ops.length && size + bytes > 1000000) break;
      ops.push(op);
      size += bytes;
    }
    for (const id of await queuedPhotoIds(ops)) {
      const body = (await db.localPhotos.get(id)) ?? (await db.pendingPhotos.get(id));
      // An unchanged synced photo may only have a preview here. The server
      // verifies all references again when accepting the journal operation.
      if (!body) continue;
      await checkActive(session);
      await request('photos/' + id, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/jpeg', ...checkpoint(session) },
        body,
      });
    }
    await checkActive(session);
    const response = await request('sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...checkpoint(session) },
      body: JSON.stringify({ deviceId, ops }),
    });
    const history = marker(response, session);
    const reply: { accepted: string[]; rejected: { reason: string }[] } = await response.json();
    if (reply.rejected.length || !ops.every((op) => reply.accepted.includes(op.id)))
      throw Error(
        'Server rejected an edit. ' +
          (reply.rejected.find((item) => item.reason !== 'Batch rolled back.')?.reason ??
            'Your changes remain on this device.'),
      );
    await acknowledge(session, ops, history);
    if (history) session.history = history;
  }
  await db.transaction('rw', [db.outbox, db.pendingPhotos, db.device_state], async () => {
    await checkActive(session);
    if (!(await db.outbox.count())) await db.pendingPhotos.clear();
  });
}

async function pull(session: Binding) {
  let cursor = session.cursor;
  let run: string | undefined;
  try {
    for (;;) {
      await checkActive(session);
      const response = await request('sync/pull?view=rows&limit=100&cursor=' + cursor, {
        headers: { ...checkpoint(session), 'X-Sprout-Household': session.householdId },
      });
      const history = marker(response, session);
      if (history) session.history = history;
      const page: PullPage = await response.json();
      if (
        !run &&
        page.nextCursor === cursor &&
        page.hasMore === false &&
        ('rows' in page ? page.rows : page.ops)?.length === 0
      ) {
        if (history) await rememberHistory(session, history);
        return;
      }
      run ??= Date.now() + ':' + newId();
      await stagePage(run, page, cursor);
      cursor = page.nextCursor;
      if (!page.hasMore) break;
    }
    await stagePhotos(run, async (id) => {
      await checkActive(session);
      return fetchPhoto(session, id, true);
    });
    await checkActive(session);
    await commitPull(session, run, cursor, session.history);
  } finally {
    if (run) await discardPull(run);
  }
}

export function syncNow() {
  if (running) return running;
  running = (async () => {
    const session = await binding();
    if (!session || paused) return;
    if (!navigator.onLine) {
      set({ status: 'offline', message: '' });
      return;
    }
    set({ status: 'syncing', message: '' });
    const account: Account = await (await request('me')).json();
    if (account.householdId !== session.householdId)
      throw Error('This account is for another garden.');
    // Verify the previous checkpoint before sending even the first queued photo.
    if ((session.history || session.cursor) && (await db.outbox.count())) {
      const check = await request('sync/pull?limit=1&cursor=' + session.cursor, {
        headers: checkpoint(session),
      });
      const history = marker(check, session);
      if (history) session.history = history;
    }
    await refreshHousehold(session, account);
    await push(session);
    await pull(session);
    if (await db.device_state.get('offlinePhotos')) {
      for (const id of await missingPhotos()) {
        await checkActive(session);
        if (!(await db.device_state.get('offlinePhotos'))) break;
        await fullPhoto(id, true);
      }
    }
    if (!(await db.gardens.count()))
      throw Error('Waiting for the first device to upload its garden.');
    failures = 0;
    retrySoon = false;
    const last = new Date();
    await db.transaction('rw', db.device_state, async () => {
      await checkActive(session);
      await db.device_state.put({ key: 'lastSync', value: last.toISOString() });
    });
    set({ status: 'synced', message: '', last });
  })()
    .catch((error) => {
      if (error instanceof HistoryChanged) {
        set({ status: 'recovery', message: error.message });
        return;
      }
      failures++;
      // A single poll can hit a restarting server without triggering an online event.
      retrySoon = failures === 1 && error instanceof TypeError;
      set({
        status: navigator.onLine ? 'attention' : 'offline',
        message: error instanceof Error ? error.message : 'Could not sync. Edits remain local.',
      });
    })
    .finally(() => {
      running = undefined;
    });
  return running;
}
export function runSync() {
  let stopped = false;
  let timer: number;
  let source: EventSource | undefined;
  function closeStream() {
    source?.close();
    source = undefined;
    set({ live: false });
  }
  function openStream() {
    if (source || typeof EventSource === 'undefined' || stopped || paused || !navigator.onLine)
      return;
    let stream: EventSource;
    try {
      stream = new EventSource('/api/sync/stream');
    } catch {
      // Some browser policies block opening a stream. Keep polling active.
      return;
    }
    source = stream;
    stream.onmessage = async (event) => {
      if (source !== stream) return;
      let cursor: number;
      try {
        cursor = JSON.parse(event.data).cursor;
      } catch {
        return;
      }
      if (!Number.isSafeInteger(cursor) || cursor < 0) return;
      if (!useStatus.getState().live) set({ live: true });
      // A push can land after our current pull's last page. Check the committed
      // cursor after that pull finishes, never advance it from an SSE hint.
      await running;
      const session = await binding().catch(() => null);
      if (source === stream && session && session.cursor < cursor && !paused && navigator.onLine)
        void tick();
    };
    stream.onerror = () => {
      if (source !== stream) return;
      set({ live: false });
      // EventSource retries dropped connections. A terminal HTTP error needs
      // a new stream after a successful authenticated poll.
      if (stream.readyState === EventSource.CLOSED) closeStream();
    };
  }
  async function tick() {
    clearTimeout(timer);
    if (!navigator.onLine) closeStream();
    await syncNow();
    if (stopped) return;
    if (useStatus.getState().status === 'synced') openStream();
    else closeStream();
    clearTimeout(timer);
    if (useStatus.getState().status === 'recovery') return;
    timer = window.setTimeout(
      () => void tick(),
      retrySoon ? 2000 : Math.min(300000, 10000 * 2 ** failures),
    );
  }
  const refresh = () => {
    if (useStatus.getState().status !== 'recovery') void tick();
  };
  async function reconnect() {
    // A request that began before the outage may still be failing.
    await running;
    if (!stopped && navigator.onLine) refresh();
  }
  refresh();
  window.addEventListener('online', reconnect);
  window.addEventListener('offline', refresh);
  window.addEventListener('focus', refresh);
  return () => {
    stopped = true;
    clearTimeout(timer);
    closeStream();
    window.removeEventListener('online', reconnect);
    window.removeEventListener('offline', refresh);
    window.removeEventListener('focus', refresh);
  };
}
export async function connect(
  register: boolean,
  email: string,
  password: string,
  profile: Profile | null | undefined,
  join?: { displayName: string; inviteCode: string },
) {
  const local = await db.device_state.get('localHouseholdId');
  const account: Account = await (
    await post('auth/' + (register || join ? 'register' : 'login'), {
      email: email.trim(),
      password,
      ...(register ? { profile, householdId: local?.value } : (join ?? {})),
    })
  ).json();
  try {
    // Registration can succeed just before a browser closes or loses its response.
    // Only recover that seed if the same household still has an empty server log.
    let seed = register;
    if (
      !seed &&
      local?.value === account.householdId &&
      !(await db.device_state.get('syncBinding')) &&
      (await db.gardens.count())
    ) {
      const page = await (await request('sync/pull?cursor=0&limit=1')).json();
      seed = Array.isArray(page.ops) && !page.ops.length && page.nextCursor === 0;
    }
    await link(account, seed);
  } catch (error) {
    await post('auth/logout', {}).catch(() => undefined);
    throw error;
  }
  failures = 0;
  await syncNow();
}
export async function disconnect() {
  paused = true;
  try {
    await running;
    if (
      (await missingPhotos()).length &&
      !window.confirm(
        'Some full photos are only on the server. Sign in again to open them or make a complete backup. Sign out anyway?',
      )
    )
      return;
    const response = await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 401)
      throw Error('Could not sign out. Reconnect and retry.');
    void currentPushSubscription()
      .then((subscription) => subscription?.unsubscribe())
      .catch(() => undefined);
    await unlink();
    set({ status: 'idle', message: '' }, true);
  } finally {
    paused = false;
  }
}
