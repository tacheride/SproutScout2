import type { Database } from './database.js';
import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { Context } from 'hono';
import { settings, ops } from './schema.js';

export const historyKey = 'sync:history';
const header = 'X-Sprout-History';

// A backup gets its own generation. Also verify an exact op at its sequence
// number so a raw SQLite rollback cannot masquerade as a caught-up replica.
export function syncHistory(db: Database) {
  db.insert(settings)
    .values({ key: historyKey, value: randomUUID(), updatedAt: new Date().toISOString() })
    .onConflictDoNothing()
    .run();
  const generation = db.select().from(settings).where(eq(settings.key, historyKey)).get()!.value;
  function matches(context: Context, householdId: string, cursor = 0) {
    const marker = context.req.header(header);
    const [version, seq, id] = marker?.split(':') ?? [];
    if (version && version !== generation) return false;
    const position = Number(seq ?? 0);
    if (!Number.isSafeInteger(position) || position < 0) return false;
    function at(n: number) {
      return db
        .select({ id: ops.id })
        .from(ops)
        .where(and(eq(ops.householdId, householdId), eq(ops.seq, n)))
        .get()?.id;
    }
    if (position && (!id || at(position) !== id)) return false;
    const last = Number(context.req.header('X-Sprout-Cursor') ?? cursor);
    return (
      Number.isSafeInteger(last) &&
      last >= 0 &&
      (!last || !!at(last)) &&
      (!cursor || cursor === last || !!at(cursor))
    );
  }
  function stamp(context: Context, householdId: string) {
    const head = historyHead(db, householdId);
    context.header(header, [generation, head?.seq ?? 0, head?.id ?? ''].join(':'));
  }
  return { matches, stamp };
}

export function historyHead(db: Database, householdId: string) {
  return db
    .select({ seq: ops.seq, id: ops.id })
    .from(ops)
    .where(eq(ops.householdId, householdId))
    .orderBy(desc(ops.seq))
    .limit(1)
    .get();
}
