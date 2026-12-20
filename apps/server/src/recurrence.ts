import { recurringTaskInstances } from '@sproutscout/core/recurrence';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { openDatabase } from './database.js';
import { gardens, tasks } from './schema.js';

type Database = ReturnType<typeof openDatabase>['database'];
const dayMs = 24 * 60 * 60 * 1000;

export function materializeRecurringTasks(database: Database, now = new Date()): number {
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

export function startRecurringTaskSchedule(database: Database, logger: Logger): () => void {
  const materialize = () => {
    try {
      const created = materializeRecurringTasks(database);
      if (created > 0) logger.info({ created }, 'materialized recurring tasks');
    } catch (error) {
      logger.error({ err: error }, 'recurring task materialization failed');
    }
  };
  materialize();
  const timer = setInterval(materialize, dayMs);
  timer.unref();
  return () => clearInterval(timer);
}
