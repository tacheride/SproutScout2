import {
  binding,
  refreshHousehold,
  link,
  unlink,
  applyRemote,
  acknowledge,
  db,
  getDeviceId,
  type Account,
  type Binding,
  type Profile,
} from '@sproutscout/local-db';
import { ulidSchema, type Op } from '@sproutscout/shared';
import { create } from 'zustand';

type State = {
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'attention';
  message: string;
  last?: Date;
  live?: boolean;
};
export const useStatus = create<State>(() => ({ status: 'idle', message: '' }));
const set = useStatus.setState;
let running: Promise<void> | undefined;
let paused = false;
let failures = 0;

async function request(path: string, init?: RequestInit) {
  const result = await fetch('/api/' + path, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    ...init,
  });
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
const photoIds = (op: Op) =>
  op.table === 'journal_entries' && Array.isArray(op.patch.photoIds)
    ? op.patch.photoIds.map((id) => ulidSchema.parse(id))
    : [];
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
    const uploads = new Set(ops.filter((op) => !op.patch.deletedAt).flatMap(photoIds));
    for (const op of ops) {
      if (op.table === 'journal_entries' && op.patch.deletedAt === null && !op.patch.photoIds) {
        for (const id of (await db.journal_entries.get(op.rowId))?.photoIds ?? []) uploads.add(id);
      }
    }
    for (const id of uploads) {
      const body = (await db.localPhotos.get(id)) ?? (await db.pendingPhotos.get(id));
      if (!body) throw Error('A journal photo is missing. Your changes are still on this device.');
      await checkActive(session);
      await request('photos/' + id, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/jpeg' },
        body,
      });
    }
    await checkActive(session);
    const reply: { accepted: string[]; rejected: { reason: string }[] } = await (
      await post('sync/push', { deviceId, ops })
    ).json();
    if (reply.rejected.length || !ops.every((op) => reply.accepted.includes(op.id)))
      throw Error(
        'Server rejected an edit. ' +
          (reply.rejected.find((item) => item.reason !== 'Batch rolled back.')?.reason ??
            'Your changes remain on this device.'),
      );
    await acknowledge(session, ops);
  }
  await db.transaction('rw', [db.outbox, db.pendingPhotos, db.device_state], async () => {
    await checkActive(session);
    if (!(await db.outbox.count())) await db.pendingPhotos.clear();
  });
}

async function pull(session: Binding) {
  let cursor = session.cursor;
  const events: Op[] = [];
  // Apply the entire backlog together. A page boundary can split a linked
  // planting/task change or a journal photo that was later removed.
  for (;;) {
    await checkActive(session);
    const page: { ops: Op[]; nextCursor: number; hasMore: boolean } = await (
      await request('sync/pull?limit=500&cursor=' + cursor)
    ).json();
    if (!page.ops.length) break;
    if (!Number.isSafeInteger(page.nextCursor) || page.nextCursor <= cursor)
      throw Error('Invalid sync response.');
    cursor = page.nextCursor;
    events.push(...page.ops);
    if (!page.hasMore) break;
  }
  if (!events.length) return;
  const photos = new Map<string, ArrayBuffer>();
  const refs = new Map<string, { clock: string; ids: string[] }>();
  const deletes = new Map<string, { clock: string; deleted: boolean }>();
  for (const op of events) {
    if (op.table !== 'journal_entries') continue;
    if ('photoIds' in op.patch && op.hlc > (refs.get(op.rowId)?.clock ?? ''))
      refs.set(op.rowId, { clock: op.hlc, ids: photoIds(op) });
    if ('deletedAt' in op.patch && op.hlc > (deletes.get(op.rowId)?.clock ?? ''))
      deletes.set(op.rowId, { clock: op.hlc, deleted: !!op.patch.deletedAt });
  }
  for (const [rowId, state] of deletes) {
    if (!state.deleted && !refs.has(rowId))
      refs.set(rowId, {
        clock: state.clock,
        ids: (await db.journal_entries.get(rowId))?.photoIds ?? [],
      });
  }
  for (const [rowId, { ids }] of refs) {
    if (deletes.get(rowId)?.deleted) continue;
    for (const id of ids) {
      if (await db.localPhotos.get(id)) continue;
      await checkActive(session);
      const response = await request('photos/' + id);
      if (response.headers.get('content-type') !== 'image/jpeg')
        throw Error('Invalid journal photo.');
      photos.set(id, await response.arrayBuffer());
    }
  }
  await applyRemote(session, events, cursor, photos);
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
    await refreshHousehold(session, account);
    await push(session);
    await pull(session);
    if (!(await db.gardens.count()))
      throw Error('Waiting for the first device to upload its garden.');
    failures = 0;
    set({ status: 'synced', message: '', last: new Date() });
  })()
    .catch((error) => {
      failures++;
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
    timer = window.setTimeout(() => void tick(), Math.min(300000, 10000 * 2 ** failures));
  }
  const refresh = () => void tick();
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
    const response = await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 401)
      throw Error('Could not sign out. Reconnect and retry.');
    await unlink();
    set({ status: 'idle', message: '' }, true);
  } finally {
    paused = false;
  }
}
