import { recurringTaskInstances } from '@sproutscout/core';
import { db } from './database.js';
import { mutate } from './mutate.js';

export async function materializeRecurringTasks(now = new Date()): Promise<number> {
  return db.transaction('rw', [db.gardens, db.tasks, db.outbox, db.device_state], async () => {
    const gardens = await db.gardens.filter((garden) => garden.deletedAt === null).toArray();
    let created = 0;
    for (const garden of gardens) {
      const templates = await db.tasks
        .where('gardenId')
        .equals(garden.id)
        .filter(
          (task) => task.source === 'manual' && task.recurrence !== null && task.deletedAt === null,
        )
        .toArray();
      for (const template of templates) {
        const instances = recurringTaskInstances(template, garden.timezone, now);
        const existing = await db.tasks.bulkGet(instances.map(({ id }) => id));
        for (const [index, instance] of instances.entries()) {
          if (existing[index]) continue;
          const { id, ...fields } = instance;
          await mutate('tasks', id, fields);
          created += 1;
        }
      }
    }
    return created;
  });
}
