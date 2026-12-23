import { createHash } from 'node:crypto';
import { ulidSchema } from '@sproutscout/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Database } from './database.js';
import type { addOwnerAuth } from './owner-auth.js';
import { photoBlobs } from './schema.js';
import { syncHistory, historyHead } from './sync-history.js';
import { pushSchema, pagination, pushOps, pullOps, pullRows } from './garden-operations.js';
import { resizePhoto } from './journal-photo.js';

const limitBody = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: (context) => context.json({ error: 'Request is too large.' }, 413),
  });
const unauthorized = (context: Context) => context.json({ error: 'Sign in required.' }, 401);

export function addGardenSync(
  app: Hono,
  database: Database,
  authenticate: ReturnType<typeof addOwnerAuth>,
  shutdown?: AbortSignal,
) {
  const history = syncHistory(database);
  const mismatch = (context: Context) =>
    context.json({ error: 'Sync history changed. Save a garden backup before recovery.' }, 412);
  const listeners = new Set<{ householdId: string; notify: () => void; close: () => void }>();
  function notifyHousehold(householdId: string) {
    for (const listener of listeners) if (listener.householdId === householdId) listener.notify();
  }
  shutdown?.addEventListener(
    'abort',
    () => {
      for (const listener of listeners) listener.close();
    },
    { once: true },
  );
  app.get('/api/sync/stream', (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    if (shutdown?.aborted) return context.body(null, 503);
    const { householdId } = account;
    const encoder = new TextEncoder();
    let cleanup: () => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        let last = -1;
        let closed = false;
        function close() {
          if (closed) return;
          cleanup();
          controller.close();
        }
        function notify(heartbeat = false) {
          if (closed) return;
          try {
            // Recheck the original cookie without prolonging an idle session.
            if (authenticate(context, false)?.householdId !== householdId) return close();
            const cursor = historyHead(database, householdId)?.seq ?? 0;
            if (cursor === last && !heartbeat) return;
            if ((controller.desiredSize ?? 0) <= 0) return close();
            const frame = cursor === last ? ': keep-alive' : 'data: ' + JSON.stringify({ cursor });
            controller.enqueue(encoder.encode(frame + '\n\n'));
            last = cursor;
          } catch {
            close();
          }
        }
        const listener = { householdId, notify, close };
        const timer = setInterval(() => notify(true), 20000);
        cleanup = () => {
          closed = true;
          clearInterval(timer);
          listeners.delete(listener);
          context.req.raw.signal.removeEventListener('abort', close);
        };
        listeners.add(listener);
        context.req.raw.signal.addEventListener('abort', close, { once: true });
        if (context.req.raw.signal.aborted) close();
        else notify();
      },
      cancel() {
        cleanup();
      },
    });
    context.header('Content-Type', 'text/event-stream; charset=utf-8');
    context.header('Cache-Control', 'no-store, no-transform');
    context.header('X-Accel-Buffering', 'no');
    return context.body(body);
  });

  app.post('/api/sync/push', async (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    if (context.req.header('content-type')?.split(';')[0]?.trim() !== 'application/json')
      return context.json({ error: 'Expected JSON.' }, 415);
    const body = pushSchema.safeParse(await context.req.json().catch(() => null));
    if (!body.success) return context.json({ error: 'Invalid sync batch.' }, 400);
    if (!history.matches(context, account.householdId)) return mismatch(context);
    const result = pushOps(database, account.householdId, account.userId, body.data);
    if (result.accepted.length) notifyHousehold(account.householdId);
    history.stamp(context, account.householdId);
    return context.json(result);
  });

  app.get('/api/sync/pull', (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const parsed = pagination.safeParse(context.req.query());
    if (!parsed.success) return context.json({ error: 'Invalid sync cursor or limit.' }, 400);
    const { cursor, limit } = parsed.data;
    if (!history.matches(context, account.householdId, cursor)) return mismatch(context);
    history.stamp(context, account.householdId);
    if (context.req.query('view') === 'rows') {
      const expected = context.req.header('X-Sprout-Household');
      if (expected && expected !== account.householdId) return mismatch(context);
      return context.json(pullRows(database, account.householdId, cursor, limit));
    }
    return context.json(pullOps(database, account.householdId, cursor, limit));
  });

  const maxPhotoBytes = 15 * 1024 * 1024;
  app.put('/api/photos/:id', limitBody(maxPhotoBytes), async (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const id = ulidSchema.safeParse(context.req.param('id'));
    if (!id.success) return context.json({ error: 'Invalid photo ID.' }, 400);
    if (context.req.header('content-type')?.toLowerCase() !== 'image/jpeg')
      return context.json({ error: 'Expected a JPEG image.' }, 415);
    if (!history.matches(context, account.householdId)) return mismatch(context);
    const jpeg = Buffer.from(await context.req.arrayBuffer());
    if (jpeg.length > maxPhotoBytes) return context.json({ error: 'Photo is too large.' }, 413);
    const key = { id: id.data, householdId: account.householdId };
    const uploadHash = createHash('sha256').update(jpeg).digest('hex');
    // The originating device retries its upload. Other devices may send the
    // normalized copy back when editing an entry or restoring a backup.
    function existing() {
      const row = database
        .select({ jpeg: photoBlobs.jpeg, uploadHash: photoBlobs.uploadHash })
        .from(photoBlobs)
        .where(and(eq(photoBlobs.householdId, key.householdId), eq(photoBlobs.id, key.id)))
        .get();
      if (!row) return;
      return row.uploadHash === uploadHash || row.jpeg.equals(jpeg)
        ? context.body(null, 204)
        : context.json({ error: 'Photo ID is already in use.' }, 409);
    }
    const prior = existing();
    if (prior) return prior;
    const full = await resizePhoto(jpeg, 2048);
    if (!full) return context.json({ error: 'Invalid JPEG image.' }, 400);
    const thumbnail = await resizePhoto(full, 400);
    if (!thumbnail) return context.json({ error: 'Cannot prepare photo.' }, 500);
    const inserted = database
      .insert(photoBlobs)
      .values({ ...key, jpeg: full, thumbnail, uploadHash })
      .onConflictDoNothing()
      .run();
    if (!inserted.changes)
      return existing() ?? context.json({ error: 'Photo upload failed.' }, 409);
    return context.body(null, 204);
  });
  app.get('/api/photos/:id', async (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const id = ulidSchema.safeParse(context.req.param('id'));
    if (!id.success) return context.json({ error: 'Invalid photo ID.' }, 400);
    const where = and(eq(photoBlobs.householdId, account.householdId), eq(photoBlobs.id, id.data));
    const expected = context.req.header('X-Sprout-Household');
    if (expected && expected !== account.householdId)
      return context.json({ error: 'Household changed.' }, 403);
    const small = context.req.query('size') === 'thumbnail';
    const photo = database
      .select({
        jpeg: small ? photoBlobs.thumbnail : photoBlobs.jpeg,
        fullBytes: sql<number>`length(${photoBlobs.jpeg})`,
      })
      .from(photoBlobs)
      .where(where)
      .get();
    if (!photo) return context.json({ error: 'Photo not found.' }, 404);
    let jpeg = photo.jpeg;
    if (!jpeg) {
      // Generate previews of pre-migration photos only when requested.
      const source = database.select({ jpeg: photoBlobs.jpeg }).from(photoBlobs).where(where).get();
      jpeg = (source && (await resizePhoto(source.jpeg, 400))) || null;
      if (!jpeg) return context.json({ error: 'Thumbnail unavailable.' }, 422);
      database.update(photoBlobs).set({ thumbnail: jpeg }).where(where).run();
    }
    context.header('X-Sprout-Photo-Bytes', String(photo.fullBytes));
    context.header('Content-Type', 'image/jpeg');
    context.header('X-Content-Type-Options', 'nosniff');
    return context.body(new Uint8Array(jpeg));
  });
  return notifyHousehold;
}
