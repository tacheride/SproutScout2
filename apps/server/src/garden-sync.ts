import { isDeepStrictEqual } from 'node:util';
import { opSchema, syncedTableSchemas, ulidSchema, type Op } from '@sproutscout/shared';
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { membersOf, memberId, type addOwnerAuth, type Database } from './owner-auth.js';
import { ops, photoBlobs, syncRows } from './schema.js';

const tables = z.enum([
  'gardens',
  'areas',
  'plantings',
  'plant_overrides',
  'tasks',
  'journal_entries',
]);
const deviceIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z\d_-]+$/);
const pushOpSchema = opSchema.extend({
  table: tables,
  deviceId: deviceIdSchema,
  hlc: z.string().regex(/^\d{13}:\d{6}:[A-Za-z\d_-]{1,128}$/),
});
type PushOp = z.infer<typeof pushOpSchema>;
const maxOps = 500;
const pushSchema = z.object({ deviceId: deviceIdSchema, ops: z.array(z.unknown()).max(maxOps) });
const pagination = z.object({
  cursor: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  limit: z.coerce.number().int().min(1).max(maxOps).default(maxOps),
});
type PushRequest = z.infer<typeof pushSchema>;
type StoredRow = typeof syncRows.$inferSelect;
const opColumns = {
  id: ops.id,
  deviceId: ops.deviceId,
  hlc: ops.hlc,
  table: ops.table,
  rowId: ops.rowId,
  kind: ops.kind,
  patch: ops.patch,
};

class BatchError extends Error {
  constructor(
    readonly index: number,
    reason: string,
  ) {
    super(reason);
  }
}

function requestOpId(input: unknown): string {
  if (typeof input !== 'object' || input === null || !('id' in input)) return '';
  const id = ulidSchema.safeParse(input.id);
  return id.success ? id.data : '';
}

function applyOperation(
  householdId: string,
  op: PushOp,
  row: StoredRow | undefined,
  index: number,
): StoredRow {
  if (!row && op.kind !== 'put') throw new BatchError(index, 'A new record requires a put.');
  const clocks = { ...row?.clocks };
  const data: Record<string, unknown> = { deletedAt: null, ...row?.data };
  const schema = syncedTableSchemas[op.table];
  const shape: Record<string, z.ZodType> = schema.shape;
  if (Object.hasOwn(op.patch, 'id') && op.patch.id !== op.rowId)
    throw new BatchError(index, 'The row ID does not match the record.');
  if (Object.hasOwn(op.patch, 'householdId') && op.patch.householdId !== householdId)
    throw new BatchError(index, 'The record belongs to another household.');
  // Local edits to an existing tombstone can also be tagged as deletes. Only an
  // explicit deletedAt field changes the deletion clock.
  if (op.kind === 'delete' && op.patch.deletedAt === null)
    throw new BatchError(index, 'Use a patch to restore a deleted record.');
  for (const [field, value] of Object.entries(op.patch)) {
    if (!Object.hasOwn(shape, field) || !shape[field]!.safeParse(value).success)
      throw new BatchError(index, `Invalid ${op.table} field: ${field.slice(0, 80)}.`);
    const clock = clocks[field];
    if (!clock || op.hlc > clock) {
      data[field] = value;
      clocks[field] = op.hlc;
    } else if (op.hlc === clock && !isDeepStrictEqual(data[field], value)) {
      throw new BatchError(index, 'A different value already uses this clock.');
    }
  }
  const validated = schema.safeParse(data);
  if (!validated.success || validated.data.id !== op.rowId)
    throw new BatchError(index, `Invalid ${op.table} record.`);
  if ('householdId' in validated.data && validated.data.householdId !== householdId)
    throw new BatchError(index, 'The record belongs to another household.');
  return { householdId, table: op.table, rowId: op.rowId, data: validated.data, clocks };
}

function pushOps(database: Database, householdId: string, userId: string, request: PushRequest) {
  try {
    const accepted = database.transaction(
      (transaction) => {
        const getRow = (table: string, rowId: string) =>
          transaction
            .select()
            .from(syncRows)
            .where(
              and(
                eq(syncRows.householdId, householdId),
                eq(syncRows.table, table),
                eq(syncRows.rowId, rowId),
              ),
            )
            .get();
        const members = new Set(membersOf(database, householdId).map((m) => m.id));
        const changedRows = new Map<string, { row: StoredRow; index: number }>();
        const batch = request.ops.map((input, index) => {
          const parsed = pushOpSchema.safeParse(input);
          if (!parsed.success) throw new BatchError(index, 'Invalid operation.');
          const op = parsed.data;
          if (op.deviceId !== request.deviceId || !op.hlc.endsWith(`:${op.deviceId}`))
            throw new BatchError(index, 'The operation device does not match.');
          return { op, index };
        });
        // A batch can arrive with a patch before the row's initial snapshot.
        // Stage complete records first, retaining input indices for acknowledgements.
        const ordered = [...batch].sort(
          (a, b) => Number(b.op.kind === 'put') - Number(a.op.kind === 'put'),
        );
        for (const { op, index } of ordered) {
          const existing = transaction
            .select({ ...opColumns, householdId: ops.householdId })
            .from(ops)
            .where(eq(ops.id, op.id))
            .get();
          if (existing) {
            if (!isDeepStrictEqual(existing, { ...op, householdId }))
              throw new BatchError(index, 'The operation ID is already in use.');
            continue;
          }
          if (
            op.table === 'tasks' &&
            typeof op.patch.completedByUserId === 'string' &&
            op.patch.completedByUserId !== memberId(userId)
          ) {
            const old = getRow(op.table, op.rowId);
            if (
              old?.data.completedByUserId !== op.patch.completedByUserId ||
              ('completedAt' in op.patch && op.patch.completedAt !== old.data.completedAt)
            )
              throw new BatchError(index, 'Cannot complete tasks for someone else.');
          }
          const row = applyOperation(householdId, op, getRow(op.table, op.rowId), index);
          transaction
            .insert(syncRows)
            .values(row)
            .onConflictDoUpdate({
              target: [syncRows.householdId, syncRows.table, syncRows.rowId],
              set: { data: row.data, clocks: row.clocks },
            })
            .run();
          transaction
            .insert(ops)
            .values({ ...op, householdId })
            .run();
          changedRows.set(`${op.table}:${op.rowId}`, { row, index });
        }
        // Check links after staging the whole batch so parent records can arrive later in it.
        for (const { row, index } of changedRows.values()) {
          const data = row.data;
          for (const [field, target] of [
            ['gardenId', 'gardens'],
            ['areaId', 'areas'],
            ['plantingId', 'plantings'],
          ] as const) {
            if (typeof data[field] === 'string' && !getRow(target, data[field]))
              throw new BatchError(index, `The ${field} record is missing from this household.`);
          }
          for (const field of ['completedByUserId', 'assigneeUserId']) {
            if (typeof data[field] === 'string' && !members.has(data[field]))
              throw new BatchError(index, `The ${field} account is outside this household.`);
          }
          if (!data.deletedAt && Array.isArray(data.photoIds)) {
            for (const id of data.photoIds as string[]) {
              const photo = transaction
                .select({ id: photoBlobs.id })
                .from(photoBlobs)
                .where(and(eq(photoBlobs.householdId, householdId), eq(photoBlobs.id, id)))
                .get();
              if (!photo)
                throw new BatchError(index, 'Upload journal photos before syncing their entries.');
            }
          }
        }
        return batch.map(({ op }) => op.id);
      },
      { behavior: 'immediate' },
    );
    return { accepted, rejected: [] };
  } catch (error) {
    if (!(error instanceof BatchError)) throw error;
    return {
      accepted: [],
      rejected: request.ops.map((input, index) => ({
        id: requestOpId(input),
        reason: index === error.index ? error.message : 'Batch rolled back.',
      })),
    };
  }
}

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
  const listeners = new Set<{ householdId: string; notify: () => void; close: () => void }>();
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
            const cursor =
              database
                .select({ seq: ops.seq })
                .from(ops)
                .where(eq(ops.householdId, householdId))
                .orderBy(desc(ops.seq))
                .limit(1)
                .get()?.seq ?? 0;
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
    const result = pushOps(database, account.householdId, account.userId, body.data);
    if (result.accepted.length) {
      for (const listener of listeners)
        if (listener.householdId === account.householdId) listener.notify();
    }
    return context.json(result);
  });

  app.get('/api/sync/pull', (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const parsed = pagination.safeParse(context.req.query());
    if (!parsed.success) return context.json({ error: 'Invalid sync cursor or limit.' }, 400);
    const { cursor, limit } = parsed.data;
    const entries = database
      .select({ seq: ops.seq, op: opColumns })
      .from(ops)
      .where(and(eq(ops.householdId, account.householdId), gt(ops.seq, cursor)))
      .orderBy(asc(ops.seq))
      .limit(limit + 1)
      .all();
    const page = entries.slice(0, limit);
    return context.json({
      ops: page.map(({ op }) => op as Op),
      nextCursor: page.at(-1)?.seq ?? cursor,
      hasMore: entries.length > limit,
    });
  });

  const maxPhotoBytes = 15 * 1024 * 1024;
  app.put('/api/photos/:id', limitBody(maxPhotoBytes), async (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const id = ulidSchema.safeParse(context.req.param('id'));
    if (!id.success) return context.json({ error: 'Invalid photo ID.' }, 400);
    if (context.req.header('content-type')?.toLowerCase() !== 'image/jpeg')
      return context.json({ error: 'Expected a JPEG image.' }, 415);
    const jpeg = Buffer.from(await context.req.arrayBuffer());
    if (jpeg.length > maxPhotoBytes) return context.json({ error: 'Photo is too large.' }, 413);
    if (!jpeg.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
      return context.json({ error: 'Invalid JPEG image.' }, 400);
    const inserted = database
      .insert(photoBlobs)
      .values({ id: id.data, householdId: account.householdId, jpeg })
      .onConflictDoUpdate({
        target: [photoBlobs.householdId, photoBlobs.id],
        set: { jpeg: sql`excluded.jpeg` },
        setWhere: sql`${photoBlobs.jpeg} = excluded.jpeg`,
      })
      .run();
    if (!inserted.changes) return context.json({ error: 'Photo ID is already in use.' }, 409);
    return context.body(null, 204);
  });
  app.get('/api/photos/:id', (context) => {
    const account = authenticate(context);
    if (!account) return unauthorized(context);
    const id = ulidSchema.safeParse(context.req.param('id'));
    if (!id.success) return context.json({ error: 'Invalid photo ID.' }, 400);
    const photo = database
      .select({ jpeg: photoBlobs.jpeg })
      .from(photoBlobs)
      .where(and(eq(photoBlobs.householdId, account.householdId), eq(photoBlobs.id, id.data)))
      .get();
    if (!photo) return context.json({ error: 'Photo not found.' }, 404);
    context.header('Content-Type', 'image/jpeg');
    context.header('X-Content-Type-Options', 'nosniff');
    return context.body(new Uint8Array(photo.jpeg));
  });
}
