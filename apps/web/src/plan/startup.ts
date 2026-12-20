import { materializeRecurringTasks } from '@sproutscout/local-db';
export function startPlan() {
  return materializeRecurringTasks();
}
