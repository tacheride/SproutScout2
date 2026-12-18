import { indoorOpening } from './dates.js';
import { calendarToday, generateTasks, type GenerateTasksInput } from '@sproutscout/core';
import { applyEdits, db, newId, type Edit } from '@sproutscout/local-db';
import {
  lifeCycleSchema,
  plantingSchema,
  type Garden,
  type Planting,
  type Task,
} from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';

export type PlantingEdit = Extract<Edit, { table: 'plantings' }>;
export const scheduleFields = [
  'method',
  'sowIndoorDate',
  'sowDate',
  'transplantDate',
  'harvestStart',
  'harvestEnd',
  'removeDate',
] as const;
export function scheduleFor(
  garden: Garden,
  plant: CatalogPlant,
  planting: Planting,
  existingTasks: Task[],
  inspectionYear?: number,
) {
  const start = planting.method === 'transplant' ? planting.transplantDate : planting.sowDate;
  const year = Number(
    start?.slice(0, 4) ??
      new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: garden.timezone }).format(
        new Date(),
      ),
  );
  const facts: GenerateTasksInput['plant'] = {
    commonName: plant.commonName,
    lifeCycle: lifeCycleSchema.parse(plant.lifeCycle),
    daysToMaturity: plant.daysToMaturity,
    sowIndoorWeeksBeforeFrost:
      typeof plant.sowIndoorWeeksBeforeFrost === 'number' ? plant.sowIndoorWeeksBeforeFrost : null,
  };
  const opening = indoorOpening(plant, garden, planting);
  const input = {
    garden,
    plant: facts,
    planting: opening ? { ...planting, sowIndoorDate: opening } : planting,
    existingTasks,
    year,
  };
  const diff = generateTasks(input);
  if (
    inspectionYear &&
    inspectionYear > year &&
    facts.lifeCycle === 'perennial' &&
    (!planting.removeDate || Number(planting.removeDate.slice(0, 4)) >= inspectionYear)
  ) {
    const yearly = generateTasks({ ...input, year: inspectionYear });
    diff.create.push(...yearly.create.filter((t) => t.type === 'inspect'));
  }
  return diff;
}

// Called once for the preview and again inside the write transaction. Recheck
// the snapshot so a confirmation cannot overwrite a newer edit in another tab.
export async function scheduleBatch(
  garden: Garden,
  plants: Map<string, CatalogPlant>,
  edits: PlantingEdit[],
) {
  const prior = await db.plantings.bulkGet(edits.map((e) => e.id));
  const byId = new Map<string, Task[]>();
  if (prior.some(Boolean)) {
    for (const task of await db.tasks.where('gardenId').equals(garden.id).toArray()) {
      if (task.deletedAt || task.source !== 'generated' || !task.plantingId) continue;
      const group = byId.get(task.plantingId) ?? [];
      group.push(task);
      byId.set(task.plantingId, group);
    }
  }
  const changes: Edit[] = [...edits],
    lines: string[] = [],
    snapshot: unknown[] = [];
  const now = new Date().toISOString();
  for (const [index, edit] of edits.entries()) {
    const old = prior[index];
    const row = plantingSchema.parse({
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      ...old,
      ...edit.patch,
      id: edit.id,
    });
    const plant = plants.get(row.plantId);
    if (!plant) throw Error('Plant is missing from this catalog');
    const existing = byId.get(row.id) ?? [];
    const diff = scheduleFor(garden, plant, row, existing);
    if (old && scheduleFields.some((key) => key in edit.patch && old[key] !== row[key])) {
      snapshot.push([old, existing, diff]);
      for (const key of scheduleFields)
        if (old[key] !== row[key])
          lines.push(
            key.replace(/[A-Z]/g, (letter) => ' ' + letter.toLowerCase()) +
              ' · ' +
              (old[key] ?? 'unset') +
              ' → ' +
              (row[key] ?? 'unset'),
          );
    }
    for (const patch of diff.create) {
      lines.push('Add · ' + patch.title + ' · ' + patch.dueDate);
      changes.push({ table: 'tasks', id: newId(), patch });
    }
    for (const { id, patch } of diff.update) {
      const before = existing.find((t) => t.id === id)!;
      lines.push(
        patch.dueDate
          ? 'Move · ' + before.title + ' · ' + before.dueDate + ' → ' + patch.dueDate
          : 'Update · ' + before.title,
      );
      changes.push({ table: 'tasks', id, patch });
    }
    for (const id of diff.remove) {
      const before = existing.find((t) => t.id === id)!;
      lines.push('Remove · ' + before.title + ' · ' + before.dueDate);
      changes.push({ table: 'tasks', id, patch: { deletedAt: now } });
    }
  }
  return { changes, lines, revision: snapshot.length ? JSON.stringify(snapshot) : null };
}

// Older plantings and newly supplied care values may unlock a missing rule.
// Never move or remove existing tasks as a side effect of opening a screen.
export async function addMissingTasks(
  garden: Garden,
  plants: Map<string, CatalogPlant>,
  areaId?: string,
) {
  await applyEdits(async () => {
    const areas = await db.areas.where('gardenId').equals(garden.id).toArray();
    const ids = areas.filter((a) => !a.deletedAt && (!areaId || a.id === areaId)).map((a) => a.id);
    const plantings = await db.plantings.where('areaId').anyOf(ids).toArray();
    if (!plantings.length) return [];
    const grouped = new Map<string, Task[]>();
    for (const task of await db.tasks.where('gardenId').equals(garden.id).toArray()) {
      if (!task.plantingId || task.deletedAt || task.source !== 'generated') continue;
      const group = grouped.get(task.plantingId) ?? [];
      group.push(task);
      grouped.set(task.plantingId, group);
    }
    const edits: Edit[] = [];
    const year = Number(calendarToday(garden.timezone).slice(0, 4));
    for (const row of plantings) {
      if (row.deletedAt || row.status === 'removed' || row.status === 'done') continue;
      const plant = plants.get(row.plantId);
      if (!plant) continue;
      const diff = scheduleFor(garden, plant, row, grouped.get(row.id) ?? [], year);
      for (const patch of diff.create) edits.push({ table: 'tasks', id: newId(), patch });
    }
    return edits;
  });
}
