import { occupancy, stableRecordId } from '@sproutscout/core';
import { hasPlans, memberships, reservations, reserved } from './blockGeometry.js';
import { plannedTasks, prepFor, plantingDates } from './growingTasks.js';
import { fromPlanting, movePlan, editStep } from './growing.js';
import { indoorOpening } from './dates.js';
import { calendarToday, generateTasks, type GenerateTasksInput } from '@sproutscout/core';
import { applyEdits, db, type Edit } from '@sproutscout/local-db';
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
  'growing',
  'method',
  'sowIndoorDate',
  'sowDate',
  'transplantDate',
  'harvestStart',
  'harvestEnd',
  'removeDate',
] as const;

function protectedTask(task: Task) {
  return task.completedAt || task.userEdited || task.snoozedUntil;
}

function generatedId(plantingId: string, ruleKey: string) {
  return stableRecordId('generated:' + plantingId + ':' + ruleKey);
}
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
  if (planting.growing)
    return plannedTasks(garden, plant, planting, existingTasks, year, inspectionYear);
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
  managingBlocks = false,
) {
  const prior = await db.plantings.bulkGet(edits.map((e) => e.id));
  const byId = new Map<string, Task[]>();
  const shared = new Map<string, Task>();
  const planned = edits.some((edit, i) => edit.patch.growing || prior[i]?.growing);
  if (prior.some(Boolean) || planned) {
    for (const task of await db.tasks.where('gardenId').equals(garden.id).toArray()) {
      if (task.source !== 'generated') continue;
      if (!task.plantingId) {
        if (task.ruleKey?.startsWith('prep:') && (!shared.has(task.ruleKey) || !task.deletedAt))
          shared.set(task.ruleKey, task);
        continue;
      }
      const group = byId.get(task.plantingId) ?? [];
      group.push(task);
      byId.set(task.plantingId, group);
    }
  }
  const rows = new Map<string, Planting>();
  const affected = new Set<string>();
  const changes: Edit[] = [],
    lines: string[] = [],
    snapshot: unknown[] = [];
  const now = new Date().toISOString();
  for (const [index, edit] of edits.entries()) {
    const old = prior[index];
    let row = plantingSchema.parse({
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      ...old,
      ...edit.patch,
      id: edit.id,
    });
    const plant = plants.get(row.plantId);
    if (!plant) throw Error('Plant is missing from this catalog');
    if (
      old?.growing &&
      !edit.patch.growing &&
      scheduleFields.some((k) => k in edit.patch && k !== 'removeDate')
    ) {
      let plan = fromPlanting(old, plant, garden);
      const start = row.transplantDate ?? row.sowDate;
      if (start && start !== plan.start) plan = movePlan(plan, plant, garden, start);
      else
        for (const [field, key] of [
          ['sowIndoorDate', 'seed_start'],
          ['harvestStart', 'harvest'],
          ['harvestEnd', 'clear'],
        ] as const) {
          if (field in edit.patch) plan = editStep(plan, key, row[field]);
        }
      const linked = plantingDates(plan, plant, garden);
      row = plantingSchema.parse({ ...row, ...linked });
      changes.push({ ...edit, patch: { ...edit.patch, ...linked } });
    } else if (
      old?.growing &&
      edit.patch.growing &&
      old.removeDate &&
      old.removeDate === old.growing.dates.clear &&
      !old.harvestStart &&
      row.harvestStart
    ) {
      row.removeDate = null;
      changes.push({ ...edit, patch: { ...edit.patch, removeDate: null } });
    } else changes.push(edit);
    rows.set(row.id, row);
    for (const p of [old, row]) {
      const prep = p && prepFor(p);
      if (prep) affected.add(prep.key);
    }
    const existing = byId.get(row.id) ?? [];
    const diff = scheduleFor(garden, plant, row, existing);
    const scheduleChanged =
      old &&
      (scheduleFields.some(
        (key) => key in edit.patch && (key === 'growing' || old[key] !== row[key]),
      ) ||
        (old.deletedAt !== row.deletedAt && !row.deletedAt) ||
        old.status !== row.status);
    if (scheduleChanged) {
      snapshot.push([old, existing, diff]);
      for (const key of scheduleFields)
        if (key !== 'growing' && old[key] !== row[key])
          lines.push(
            key.replace(/[A-Z]/g, (letter) => ' ' + letter.toLowerCase()) +
              ' · ' +
              (old[key] ?? 'unset') +
              ' → ' +
              (row[key] ?? 'unset'),
          );
    }
    for (const patch of diff.create) {
      const removed = existing.find((task) => task.deletedAt && task.ruleKey === patch.ruleKey);
      if (removed && (!scheduleChanged || protectedTask(removed))) continue;
      lines.push('Add · ' + patch.title + ' · ' + patch.dueDate);
      // Restore an explicitly re-enabled rule, retaining its ID and assignment.
      changes.push({
        table: 'tasks',
        id: removed?.id ?? generatedId(patch.plantingId, patch.ruleKey),
        patch: removed
          ? { ...patch, deletedAt: null, assigneeUserId: removed.assigneeUserId }
          : patch,
      });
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
  // Calendar edits, drag and fill can all reach this transaction. Validate
  // against the current area even if the editor still has an older snapshot.
  if (!managingBlocks) {
    const areas = await db.areas.bulkGet([...new Set([...rows.values()].map((r) => r.areaId))]);
    for (const area of areas) {
      if (!area || !hasPlans(area)) continue;
      const members = memberships(area);
      const booked = reservations(
        area,
        await db.plantings.where('areaId').equals(area.id).toArray(),
      );
      for (const row of rows.values()) {
        if (row.areaId !== area.id) continue;
        if (members.has(row.id)) throw Error('Manage this crop in Garden Blocks.');
        if (row.deletedAt || row.status === 'removed' || row.xCm === null || row.yCm === null)
          continue;
        const plant = plants.get(row.plantId);
        if (
          reserved(
            area,
            booked,
            { x: row.xCm, y: row.yCm },
            (row.spacingCmOverride ?? plant?.spacingCm ?? 0) / 2,
            occupancy(row),
          )
        )
          throw Error('A Garden Block is reserved for these dates.');
      }
    }
  }
  if (affected.size) {
    const areaIds = [
      ...new Set([...rows.values(), ...prior].flatMap((p) => (p ? [p.areaId] : []))),
    ];
    for (const row of await db.plantings.where('areaId').anyOf(areaIds).toArray())
      if (!rows.has(row.id)) rows.set(row.id, row);
    const due = new Map<string, Task['dueDate']>();
    for (const row of rows.values()) {
      const prep = prepFor(row);
      if (prep && (!due.has(prep.key) || prep.date < due.get(prep.key)!))
        due.set(prep.key, prep.date);
    }
    for (const key of affected) {
      const task = shared.get(key),
        date = due.get(key);
      if (snapshot.length) snapshot.push([key, task, date]);
      if (task && protectedTask(task)) continue;
      if (task) {
        if (task.deletedAt ? !date : task.dueDate === date) continue;
        changes.push({
          table: 'tasks',
          id: task.id,
          patch: date ? { dueDate: date, deletedAt: null } : { deletedAt: now },
        });
        lines.push(
          date
            ? 'Move · Prepare bed · ' + task.dueDate + ' → ' + date
            : 'Remove · Prepare bed · ' + task.dueDate,
        );
      } else if (date) {
        const areaId = [...rows.values()].find((r) => prepFor(r)?.key === key)!.areaId;
        changes.push({
          table: 'tasks',
          id: stableRecordId('prep:' + garden.id + ':' + key),
          patch: {
            areaId,
            gardenId: garden.id,
            plantingId: null,
            type: 'bed_prep',
            title: 'Prepare bed',
            notes:
              'Check soil moisture, clear debris and leave space for supports. Shared across the planting week.',
            dueDate: date,
            source: 'generated',
            ruleKey: key,
            userEdited: false,
            assigneeUserId: null,
            completedAt: null,
            completedByUserId: null,
            snoozedUntil: null,
            recurrence: null,
          },
        });
        lines.push('Add · Prepare bed · ' + date);
      }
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
      if (!task.plantingId || task.source !== 'generated') continue;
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
      const existing = grouped.get(row.id) ?? [];
      const knownRules = new Set(existing.map((task) => task.ruleKey));
      const diff = scheduleFor(garden, plant, row, existing, year);
      for (const patch of diff.create) {
        if (!knownRules.has(patch.ruleKey))
          edits.push({ table: 'tasks', id: generatedId(row.id, patch.ruleKey), patch });
      }
    }
    return edits;
  });
}
