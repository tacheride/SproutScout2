import { applyEdits, db, type Edit } from '@sproutscout/local-db';
import { isoDateSchema, type Garden } from '@sproutscout/shared';
import { datedTaskId, type ForecastHour, type NightLow } from '@sproutscout/core';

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
      const ruleKey = 'frost:' + night;
      // Include tombstones and completed tasks so refresh never recreates dismissed work.
      if (tasks.some((t) => t.source === 'weather' && t.ruleKey === ruleKey)) continue;
      edits.push({
        table: 'tasks',
        id: datedTaskId('frost:' + garden.id, isoDateSchema.parse(night)),
        patch: {
          gardenId: garden.id,
          areaId: null,
          plantingId: null,
          type: 'frost_protect',
          title: 'Protect plants from frost',
          notes:
            'Check the forecast before nightfall. At risk when warned: ' + names.join(', ') + '.',
          dueDate: isoDateSchema.parse(night),
          completedAt: null,
          completedByUserId: null,
          snoozedUntil: null,
          source: 'weather',
          ruleKey,
          userEdited: false,
          recurrence: null,
          assigneeUserId: null,
          deletedAt: null,
        },
      });
    }
    return edits;
  });
}
