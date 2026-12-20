import { reconcileTasks, type GeneratedTaskCreate } from '@sproutscout/core';
import { isoDateSchema, type Garden, type Planting, type Task } from '@sproutscout/shared';
import { startOfISOWeek, format, parseISO } from 'date-fns';
import type { CatalogPlant } from '../catalog-client.js';
import { shiftDay, planDates, type Schedule } from './dates.js';
import { fromPlanting, growingSteps } from './growing.js';

export function plantingDates(
  plan: Schedule,
  plant: CatalogPlant,
  garden: Garden,
): Partial<Planting> {
  const interval = planDates(plan, plant);
  const { steps, error } = growingSteps(plan, plant, garden);
  if (error || !interval) throw Error(error || 'Choose an end date.');
  const date = (key: string) =>
    isoDateSchema.safeParse(steps.find((s) => s.key === key)?.date).data ?? null;
  const transplant = plan.method === 'transplant';
  return {
    method: plan.method,
    growing: {
      ...plan.growing!,
      dates: { ...plan.growing!.dates, ...(plan.end ? { clear: plan.end } : {}) },
    },
    sowDate: transplant ? null : interval.start,
    transplantDate: transplant ? interval.start : null,
    sowIndoorDate: date('seed_start'),
    harvestStart: date('harvest'),
    harvestEnd: date('harvest') ? interval.end : null,
    ...(!date('harvest') ? { removeDate: interval.end } : {}),
  };
}

const types: Record<string, Task['type']> = {
  seed_start: 'seed_start',
  check_germination: 'inspect',
  harden_off: 'harden_off',
  plant: 'plant',
  harvest: 'harvest',
  clear: 'clear',
  inspect: 'inspect',
  care: 'inspect',
};
export function plannedTasks(
  garden: Garden,
  plant: CatalogPlant,
  row: Planting,
  existingTasks: Task[],
  year: number,
  inspectionYear?: number,
) {
  const candidates = new Map<string, GeneratedTaskCreate>();
  const active = !row.deletedAt && row.status !== 'removed' && row.status !== 'done';
  const plan = fromPlanting(row, plant, garden);
  const { steps } = growingSteps(plan, plant, garden);
  const stop = row.harvestStart ?? row.harvestEnd ?? row.removeDate;
  for (const s of steps) {
    if (!active || !s.date || s.skipped || s.key === 'bed_prep') continue;
    const add = (ruleKey: string, date: string) => {
      if (row.removeDate && date > row.removeDate) return;
      candidates.set(ruleKey, {
        gardenId: garden.id,
        areaId: row.areaId,
        plantingId: row.id,
        ruleKey,
        source: 'generated',
        type: types[s.key] ?? 'other',
        title: s.key.startsWith('custom')
          ? s.title
          : s.title + ' · ' + (row.label || plant.commonName),
        notes: s.note + ' · ' + s.detail,
        dueDate: isoDateSchema.parse(date),
        completedAt: null,
        completedByUserId: null,
        snoozedUntil: null,
        userEdited: false,
        recurrence: null,
        assigneeUserId: null,
      });
    };
    if (s.key === 'care' && stop) {
      for (let n = 0, date = s.date; date < stop && n < 366; n++, date = shiftDay(date, 14))
        add('care:' + n, date);
    } else if (s.key === 'inspect') {
      add('inspect:' + s.date.slice(0, 4), s.date);
      if (inspectionYear && inspectionYear > Number(s.date.slice(0, 4)) && garden.lastSpringFrost) {
        const frost = isoDateSchema.safeParse(inspectionYear + '-' + garden.lastSpringFrost);
        if (frost.success) add('inspect:' + inspectionYear, shiftDay(frost.data, -14));
      }
    } else add(s.key, s.date);
  }
  return reconcileTasks({ planting: row, garden, year, existingTasks }, candidates, [], true);
}

export function prepFor(row: Planting) {
  const start = row.transplantDate ?? row.sowDate;
  if (
    !start ||
    !row.growing ||
    row.growing.skipped.includes('bed_prep') ||
    row.deletedAt ||
    row.status === 'removed' ||
    row.status === 'done'
  )
    return;
  const monday = format(startOfISOWeek(parseISO(start)), 'yyyy-MM-dd');
  return {
    key: 'prep:' + row.areaId + ':' + monday,
    date: isoDateSchema.parse(row.growing.dates.bed_prep ?? shiftDay(start, -7)),
  };
}
