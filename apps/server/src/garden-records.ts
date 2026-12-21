import {
  areaSchema,
  gardenSchema,
  plantingSchema,
  plantOverrideSchema,
  taskSchema,
} from '@sproutscout/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Database } from './database.js';
import { syncRows } from './schema.js';

// Use a single SQLite snapshot. Never mix a household's synced data with
// legacy tables, even if the snapshot contains no active gardens.
export function readGardens(
  db: Database,
  householdId: string,
  scope: 'calendar' | 'gardens' | 'digest' | 'frost' | 'recurrence',
) {
  const tables = {
    gardens: ['gardens'],
    digest: ['gardens', 'areas', 'tasks'],
    frost: ['gardens', 'areas', 'plantings', 'plant_overrides'],
    calendar: ['gardens', 'areas', 'plantings', 'tasks'],
    recurrence: ['gardens', 'areas', 'tasks'],
  }[scope];
  const rows = db
    .select({ table: syncRows.table, id: syncRows.rowId, data: syncRows.data })
    .from(syncRows)
    .where(
      and(
        eq(syncRows.householdId, householdId),
        inArray(syncRows.table, tables),
        scope === 'recurrence'
          ? sql`(${syncRows.table} <> 'tasks' OR (json_extract(${syncRows.data}, '$.source')='manual' AND json_extract(${syncRows.data}, '$.recurrence') IS NOT NULL))`
          : undefined,
      ),
    )
    .orderBy(asc(syncRows.rowId))
    .all();

  function active<T extends { id: string; deletedAt: string | null }>(
    table: string,
    schema: z.ZodType<T>,
  ) {
    return rows.flatMap((row) => {
      if (row.table !== table || row.data?.deletedAt) return [];
      const result = schema.safeParse(row.data);
      return result.success && result.data.id === row.id ? [result.data] : [];
    });
  }
  const gardens = active('gardens', gardenSchema).filter((g) => g.householdId === householdId);
  const areas = active('areas', areaSchema);
  const plantings = active('plantings', plantingSchema);
  const tasks = active('tasks', taskSchema);
  const overrides = active('plant_overrides', plantOverrideSchema).filter(
    (o) => o.householdId === householdId,
  );
  // Reserve deleted occurrence IDs too. A missing instance may be projected
  // in a digest, but a dismissed one must never be projected again.
  const knownTaskIds = new Set(rows.filter((row) => row.table === 'tasks').map((row) => row.id));
  return gardens.map((garden) => {
    const beds = areas.filter((area) => area.gardenId === garden.id);
    const ids = new Set(beds.map((area) => area.id));
    return {
      garden,
      areas: beds,
      overrides,
      knownTaskIds,
      plantings: plantings.filter((p) => ids.has(p.areaId)),
      tasks: tasks.filter((t) => t.gardenId === garden.id && (!t.areaId || ids.has(t.areaId))),
    };
  });
}
export type GardenRecords = ReturnType<typeof readGardens>[number];
