import { recurringTaskInstances } from '@sproutscout/core/recurrence';
import { and, eq, isNotNull, isNull, notExists } from 'drizzle-orm';
import type { Database } from './database.js';
import { gardens, syncRows, tasks } from './schema.js';

// Older databases may have standalone relational gardens. Once a household
// has a synced garden (even a tombstone), never run a competing legacy job.
function legacyOnly(db: Database) {
  return notExists(
    db
      .select({ id: syncRows.rowId })
      .from(syncRows)
      .where(and(eq(syncRows.householdId, gardens.householdId), eq(syncRows.table, 'gardens'))),
  );
}
export function legacyLocation(db: Database, gardenId: string) {
  return db
    .select({ latitude: gardens.latitude, longitude: gardens.longitude })
    .from(gardens)
    .where(and(eq(gardens.id, gardenId), isNull(gardens.deletedAt), legacyOnly(db)))
    .get();
}

export function materializeLegacyTasks(database: Database, now: Date): number {
  const timestamp = now.toISOString();
  return database.transaction(
    (transaction) => {
      const templates = transaction
        .select({ task: tasks, timezone: gardens.timezone })
        .from(tasks)
        .innerJoin(gardens, eq(gardens.id, tasks.gardenId))
        .where(
          and(
            eq(tasks.source, 'manual'),
            isNotNull(tasks.recurrence),
            isNull(tasks.deletedAt),
            isNull(gardens.deletedAt),
            legacyOnly(database),
          ),
        )
        .all();

      let created = 0;
      for (const { task, timezone } of templates) {
        const instances = recurringTaskInstances(task, timezone, now);
        if (instances.length === 0) continue;
        created += transaction
          .insert(tasks)
          .values(
            instances.map((instance) => ({
              ...instance,
              createdAt: timestamp,
              updatedAt: timestamp,
            })),
          )
          .onConflictDoNothing({ target: tasks.id })
          .run().changes;
      }
      return created;
    },
    { behavior: 'immediate' },
  );
}
