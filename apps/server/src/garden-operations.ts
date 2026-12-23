import { isDeepStrictEqual } from 'node:util';
import { datedTaskId, stableRecordId } from '@sproutscout/core/recurrence';
import { opSchema, syncedTableSchemas, ulidSchema, type Task } from '@sproutscout/shared';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from './database.js';
import { membersOf, memberId } from './owner-auth.js';
import { generationKey, reconcileCreation } from './reconcile-creation.js';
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
export type PushOp = z.infer<typeof pushOpSchema>;
const maxOps = 500;
export const pushSchema = z.object({
  deviceId: deviceIdSchema,
  ops: z.array(z.unknown()).max(maxOps),
});
export const pagination = z.object({
  cursor: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  limit: z.coerce.number().int().min(1).max(maxOps).default(maxOps),
});
type PushRequest = z.infer<typeof pushSchema>;
export type StoredRow = Omit<typeof syncRows.$inferSelect, 'lastSeq'>;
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

export function pushOps(
  database: Database,
  householdId: string,
  userId: string,
  request: PushRequest,
) {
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
        const rules = new Map<string, string>();
        if (
          batch.some(
            ({ op }) =>
              op.table === 'tasks' && op.kind === 'put' && op.patch.source === 'generated',
          )
        ) {
          for (const stored of transaction
            .select({ rowId: syncRows.rowId, data: syncRows.data })
            .from(syncRows)
            .where(and(eq(syncRows.householdId, householdId), eq(syncRows.table, 'tasks')))
            .all()) {
            const key = generationKey(stored.data);
            if (key) rules.set(key, stored.rowId);
          }
        }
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
          const previous = getRow(op.table, op.rowId);
          let row = applyOperation(householdId, op, previous, index);
          if (
            op.table === 'journal_entries' &&
            (row.data.harvestTaskId || previous?.data.harvestTaskId)
          ) {
            if (
              !row.data.harvestTaskId ||
              op.rowId !== stableRecordId('harvest:' + row.data.harvestTaskId)
            )
              throw new BatchError(index, 'Invalid harvest task link.');
          }
          const key = op.table === 'tasks' ? generationKey(row.data) : undefined;
          const competing = key && rules.get(key);
          const correction = reconcileCreation(
            op,
            previous,
            !!competing && competing !== op.rowId && !previous,
          );
          if (correction) row = applyOperation(householdId, correction, row, index);
          if (key && !row.data.deletedAt) rules.set(key, op.rowId);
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
          if (correction)
            transaction
              .insert(ops)
              .values({ ...correction, householdId })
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
          if (typeof data.harvestTaskId === 'string') {
            const source = getRow('tasks', data.harvestTaskId)?.data;
            if (source?.type !== 'harvest' || source.gardenId !== data.gardenId)
              throw new BatchError(index, 'Harvest entry requires a harvest task in this garden.');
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

// The same cursor works for a new replica and for catching up. A row
// edited between requests moves forward and may safely appear again.
export function pullRows(db: Database, householdId: string, cursor: number, limit: number) {
  const page = db
    .select({
      table: syncRows.table,
      rowId: syncRows.rowId,
      data: syncRows.data,
      clocks: syncRows.clocks,
      seq: syncRows.lastSeq,
    })
    .from(syncRows)
    .where(and(eq(syncRows.householdId, householdId), gt(syncRows.lastSeq, cursor)))
    .orderBy(asc(syncRows.lastSeq))
    .limit(limit + 1)
    .all();
  const rows = page.slice(0, limit);
  return { rows, nextCursor: rows.at(-1)?.seq ?? cursor, hasMore: page.length > limit };
}

export function pullOps(database: Database, householdId: string, cursor: number, limit: number) {
  const entries = database
    .select({ seq: ops.seq, op: opColumns })
    .from(ops)
    .where(and(eq(ops.householdId, householdId), gt(ops.seq, cursor)))
    .orderBy(asc(ops.seq))
    .limit(limit + 1)
    .all();
  const page = entries.slice(0, limit);
  return {
    ops: page.map(({ op }) => op),
    nextCursor: page.at(-1)?.seq ?? cursor,
    hasMore: entries.length > limit,
  };
}

// Both background producers create tasks through the normal operation log.
// Check existence under the write lock, including tombstones and edits.
export function insertScheduledTasks(
  db: Database,
  householdId: string,
  userId: string,
  now: Date,
  tasks: Task[],
) {
  if (!tasks.length) return 0;
  return db.transaction(
    (tx) => {
      const existing = tx
        .select({ id: syncRows.rowId })
        .from(syncRows)
        .where(
          and(
            eq(syncRows.householdId, householdId),
            eq(syncRows.table, 'tasks'),
            inArray(
              syncRows.rowId,
              tasks.map((t) => t.id),
            ),
          ),
        )
        .all();
      const known = new Set(existing.map((row) => row.id));
      const deviceId = tasks[0]!.source === 'weather' ? 'server-frost' : 'server-recurring';
      const batch = tasks.flatMap((task) => {
        if (known.has(task.id)) return [];
        known.add(task.id);
        const key = task.source === 'weather' ? task.gardenId : task.id;
        return [
          {
            id: datedTaskId(deviceId + ':' + householdId + ':' + key, task.dueDate),
            deviceId,
            hlc: String(now.getTime()).padStart(13, '0') + ':000000:' + deviceId,
            table: 'tasks',
            rowId: task.id,
            kind: 'put',
            patch: task,
          },
        ];
      });
      if (!batch.length) return 0;
      const result = pushOps(db, householdId, userId, { deviceId, ops: batch });
      if (result.rejected.length) throw Error('Scheduled task failed validation.');
      return result.accepted.length;
    },
    { behavior: 'immediate' },
  );
}
