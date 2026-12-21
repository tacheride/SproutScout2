import { applyEdits, db, type Edit } from '@sproutscout/local-db';
import { type Garden } from '@sproutscout/shared';
import { frostTask, type ForecastHour, type NightLow } from '@sproutscout/core';

export type Settings = {
  source: 'manual' | 'live' | 'off';
  thresholdC: number;
  tasks: boolean;
  lows: NightLow[];
  location?: { latitude: number; longitude: number };
};
export type Forecast = { hours: ForecastHour[]; fetchedAt: string };
export function readLocal<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export async function ensureTasks(garden: Garden, nights: { night: string; names: string[] }[]) {
  if (!nights.length) return;
  await applyEdits(async () => {
    const tasks = await db.tasks.where('gardenId').equals(garden.id).toArray();
    const edits: Edit[] = [];
    for (const { night, names } of nights) {
      const { id, ...patch } = frostTask(garden.id, night, names);
      // Include legacy IDs, edits and tombstones.
      if (tasks.some((t) => t.id === id || (t.source === 'weather' && t.ruleKey === patch.ruleKey)))
        continue;
      edits.push({ table: 'tasks', id, patch });
    }
    return edits;
  });
}
