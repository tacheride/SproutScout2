import { recurringTaskInstances } from '@sproutscout/core/recurrence';
import { and, eq, isNull } from 'drizzle-orm';
import type { Logger } from 'pino';
import type { Database } from './database.js';
import { readGardens } from './garden-records.js';
import { insertScheduledTasks } from './garden-operations.js';
import { materializeLegacyTasks } from './legacy-gardens.js';
import { households, users } from './schema.js';
const dayMs = 24 * 60 * 60 * 1000;

export function materializeRecurringTasks(
  database: Database,
  now = new Date(),
  notify?: (householdId: string) => void,
): number {
  let created = materializeLegacyTasks(database, now);
  const owners = database
    .select({ householdId: households.id, ownerId: users.id })
    .from(households)
    .innerJoin(users, eq(users.householdId, households.id))
    .where(and(eq(users.role, 'owner'), isNull(households.deletedAt), isNull(users.deletedAt)))
    .all();
  const timestamp = now.toISOString();

  for (const { householdId, ownerId } of owners) {
    const count = database.transaction(
      () => {
        let created = 0;
        for (const { garden, tasks } of readGardens(database, householdId, 'recurrence')) {
          for (const template of tasks) {
            const instances = recurringTaskInstances(template, garden.timezone, now).map((row) => ({
              ...row,
              createdAt: timestamp,
              updatedAt: timestamp,
            }));
            created += insertScheduledTasks(database, householdId, ownerId, now, instances);
          }
        }
        return created;
      },
      { behavior: 'immediate' },
    );
    if (count) notify?.(householdId);
    created += count;
  }
  return created;
}

export function startRecurringTaskSchedule(run: () => number, logger: Logger): () => void {
  const materialize = () => {
    try {
      const created = run();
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
