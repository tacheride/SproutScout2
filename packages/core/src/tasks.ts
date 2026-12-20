import { isoDateSchema } from '@sproutscout/shared';
import type { Garden, IsoDate, Plant, Planting, Task } from '@sproutscout/shared';

const titles = {
  seed_start: 'Start seeds for',
  harden_off: 'Harden off',
  plant: 'Plant',
  harvest: 'Harvest',
  clear: 'Clear',
  inspect: 'Inspect',
};

type TaskRule = keyof typeof titles;

export type GenerateTasksInput = {
  planting: Pick<
    Planting,
    | 'id'
    | 'areaId'
    | 'method'
    | 'sowIndoorDate'
    | 'sowDate'
    | 'transplantDate'
    | 'harvestStart'
    | 'harvestEnd'
    | 'removeDate'
    | 'status'
    | 'deletedAt'
  >;
  plant: Pick<Plant, 'commonName' | 'lifeCycle' | 'sowIndoorWeeksBeforeFrost' | 'daysToMaturity'>;
  garden: Pick<Garden, 'id' | 'lastSpringFrost'>;
  year: number;
  existingTasks: readonly Task[];
};

export type GeneratedTaskCreate = Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & {
  plantingId: Planting['id'];
  areaId: Planting['areaId'];
  source: 'generated';
  type: Task['type'];
  ruleKey: string;
};

export type GeneratedTaskUpdate = {
  id: Task['id'];
  patch: Partial<Pick<Task, 'areaId' | 'type' | 'title' | 'dueDate' | 'notes'>>;
};

type ScheduleField =
  | 'sowIndoorDate'
  | 'sowIndoorWeeksBeforeFrost'
  | 'lastSpringFrost'
  | 'sowDate'
  | 'transplantDate'
  | 'harvestStart'
  | 'daysToMaturity'
  | 'removeDate'
  | 'harvestEnd'
  | 'lifeCycle';

export type TaskMissingData = { ruleKey: TaskRule; fields: ScheduleField[]; message: string };

export type GeneratedTaskDiff = {
  create: GeneratedTaskCreate[];
  update: GeneratedTaskUpdate[];
  remove: Task['id'][];
  missingData: TaskMissingData[];
};

function isoDate(value: unknown): IsoDate | null {
  const parsed = isoDateSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function shiftDay(date: IsoDate, days: number): IsoDate | null {
  return isoDate(new Date(Date.parse(date) + days * DAY_MS).toJSON()?.slice(0, 10));
}

export function generateTasks({
  planting,
  plant,
  garden,
  year,
  existingTasks,
}: GenerateTasksInput): GeneratedTaskDiff {
  const candidates = new Map<string, GeneratedTaskCreate>();
  const missingData: TaskMissingData[] = [];
  const yearText = String(year).padStart(4, '0');
  // Keep each year's inspection under its own key even if frost offsets cross New Year's Day.
  const inspectionKey = `inspect:${yearText}`;
  const removed = planting.deletedAt !== null || planting.status === 'removed';

  function add(
    rule: TaskRule,
    dueDate: IsoDate | null,
    fields: ScheduleField[],
    message: string,
    notes: Task['notes'] = null,
  ) {
    if (dueDate === null) {
      missingData.push({ ruleKey: rule, fields, message });
      return;
    }
    const ruleKey = rule === 'inspect' ? inspectionKey : rule;
    candidates.set(ruleKey, {
      gardenId: garden.id,
      plantingId: planting.id,
      areaId: planting.areaId,
      type: rule,
      title: `${titles[rule]} ${plant.commonName}`,
      notes,
      dueDate,
      completedAt: null,
      completedByUserId: null,
      snoozedUntil: null,
      source: 'generated',
      ruleKey,
      userEdited: false,
      recurrence: null,
      assigneeUserId: null,
    });
  }

  if (!removed) {
    const frost = isoDate(`${yearText}-${garden.lastSpringFrost ?? ''}`);
    const plantDateField = planting.method === 'transplant' ? 'transplantDate' : 'sowDate';
    const plantDateLabel = planting.method === 'transplant' ? 'transplant date' : 'sow date';
    const plantDate = planting[plantDateField];

    if (planting.method === 'transplant') {
      const weeks = plant.sowIndoorWeeksBeforeFrost;
      const missing: ScheduleField[] = ['sowIndoorDate'];
      if (weeks === null) missing.push('sowIndoorWeeksBeforeFrost');
      if (frost === null) missing.push('lastSpringFrost');
      const seedStart =
        planting.sowIndoorDate ??
        (frost && weeks !== null ? shiftDay(frost, -Math.round(weeks * 7)) : null);
      add(
        'seed_start',
        seedStart,
        missing,
        'Enter an indoor sow date, or set the garden’s last spring frost and supply weeks before frost in plant care.',
      );
      add(
        'harden_off',
        planting.transplantDate && shiftDay(planting.transplantDate, -7),
        ['transplantDate'],
        'Enter a transplant date to schedule hardening off seven days earlier.',
      );
    }

    add('plant', plantDate, [plantDateField], `Enter a ${plantDateLabel} to schedule planting.`);

    const maturity = plant.daysToMaturity;
    const missingHarvest: ScheduleField[] = ['harvestStart'];
    if (plantDate === null) missingHarvest.push(plantDateField);
    if (maturity === null) missingHarvest.push('daysToMaturity');
    const harvestDate =
      planting.harvestStart ??
      (plantDate && maturity !== null ? shiftDay(plantDate, Math.round(maturity)) : null);
    add(
      'harvest',
      harvestDate,
      missingHarvest,
      `Enter a harvest start date, or provide a ${plantDateLabel} and days to maturity in plant care.`,
      planting.harvestStart === null
        ? 'Derived from the planting date and days to maturity.'
        : null,
    );

    if (plant.lifeCycle === 'annual') {
      add(
        'clear',
        planting.removeDate ?? planting.harvestEnd,
        ['removeDate', 'harvestEnd'],
        'Enter a removal date or harvest end date to schedule clearing.',
      );
    }
    if (plant.lifeCycle === 'perennial') {
      add(
        'inspect',
        frost && shiftDay(frost, -14),
        ['lastSpringFrost'],
        `Set the garden’s last spring frost for ${year} to schedule a perennial inspection.`,
      );
    }
    if (plant.lifeCycle === 'unknown') {
      missingData.push({
        ruleKey: 'clear',
        fields: ['lifeCycle'],
        message:
          'Set the life cycle in plant care to determine whether to schedule clearing or inspection.',
      });
    }
  }

  return reconcileTasks({ planting, garden, year, existingTasks }, candidates, missingData);
}

export function reconcileTasks(
  { planting, garden, year, existingTasks }: Omit<GenerateTasksInput, 'plant'>,
  candidates: Map<string, GeneratedTaskCreate>,
  missingData: TaskMissingData[] = [],
  planned = false,
): GeneratedTaskDiff {
  const inspectionKey = 'inspect:' + String(year).padStart(4, '0');
  const removed = planting.deletedAt !== null || planting.status === 'removed';
  const update: GeneratedTaskUpdate[] = [];
  const remove: Task['id'][] = [];
  const matched = new Set<string>();
  for (const task of existingTasks) {
    const key = task.ruleKey;
    if (
      task.source !== 'generated' ||
      task.deletedAt !== null ||
      task.plantingId !== planting.id ||
      task.gardenId !== garden.id ||
      key === null
    ) {
      continue;
    }
    const candidate = candidates.get(key);
    if (candidate) matched.add(key);
    if (task.completedAt !== null || task.userEdited || (planned && task.snoozedUntil)) continue;
    if (candidate) {
      const patch: GeneratedTaskUpdate['patch'] = {};
      if (task.areaId !== candidate.areaId) patch.areaId = candidate.areaId;
      if (task.type !== candidate.type) patch.type = candidate.type;
      if (task.title !== candidate.title) patch.title = candidate.title;
      if (task.dueDate !== candidate.dueDate) patch.dueDate = candidate.dueDate;
      if (task.notes !== candidate.notes) patch.notes = candidate.notes;
      if (Object.keys(patch).length > 0) update.push({ id: task.id, patch });
    } else if (
      (planned && /^(check_germination|support|care:\d+|custom\d+)$/.test(key)) ||
      (key !== 'inspect' && Object.hasOwn(titles, key)) ||
      key === inspectionKey ||
      (removed && (key === 'inspect' || /^inspect:\d{4}$/.test(key)))
    ) {
      remove.push(task.id);
    }
  }

  const create = [...candidates.values()].filter((task) => !matched.has(task.ruleKey));
  return { create, update, remove, missingData };
}
