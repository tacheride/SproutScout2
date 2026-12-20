import { db, newId, type Edit } from '@sproutscout/local-db';
import { occupancy, overlaps } from '@sproutscout/core';
import {
  plantingSchema,
  type Area,
  type Garden,
  type Planting,
  type Task,
} from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { blockLayout, fitBlock, hasPlans, intersects } from './blockGeometry.js';
import { sequence, templates } from './blockPlans.js';
import type { BlockPreview, BlockTemplate, BlockRound } from './blockTypes.js';
import { plantingDates, prepFor } from './growingTasks.js';
import { fromPlanting } from './growing.js';
import { scheduleBatch, scheduleFor, type PlantingEdit } from './scheduleBatch.js';

export type BlockContext = {
  area: Area;
  garden: Garden;
  year: number;
  plants: Map<string, CatalogPlant>;
  rows: Planting[];
};
const letter = (i: number) => 'ABCD'[i]!;
function group(context: BlockContext, index: number, round: BlockRound) {
  const { area, garden } = context;
  const { plant, plan } = round;
  const fit = fitBlock(area, index, plant.spacingCm ?? 0, plant.rowSpacingCm);
  if (!fit.ok || !fit.value.length)
    throw Error(!fit.ok ? fit.error : plant.commonName + ' needs more room.');
  const points = fit.value;
  const center = points.reduce(
    (sum, p) => ({ x: sum.x + p.x / points.length, y: sum.y + p.y / points.length }),
    { x: 0, y: 0 },
  );
  // Pick a valid grid site near the center, including for concave areas.
  const dist = (p: typeof center) => Math.hypot(p.x - center.x, p.y - center.y);
  const point = points.reduce((a, b) => (dist(a) < dist(b) ? a : b));
  return {
    areaId: area.id,
    plantId: plant.slug,
    label: 'Block ' + letter(index) + ' · ' + plant.commonName,
    xCm: point.x,
    yCm: point.y,
    regionPointsCm: null,
    regionPattern: null,
    quantity: points.length,
    spacingCmOverride: plant.spacingCm,
    removeDate: null,
    status: 'planned' as const,
    successionGroupId: null,
    notes: null,
    ...plantingDates(plan, plant, garden),
  };
}

export function previewBlock(
  context: BlockContext,
  index: number,
  template: BlockTemplate,
  shift: number,
): BlockPreview {
  const { garden, area, year, plants, rows } = context;
  const result = sequence(template, year, shift, garden, area, plants);
  const { widths } = blockLayout(area);
  const errors = [...result.errors],
    warnings = [...result.warnings];
  if (widths[index]! + 0.001 < template.minWidthCm) errors.push('This plan needs a wider block.');
  const rounds = result.rounds.map((round) => {
    try {
      const patch = group(context, index, round);
      const timestamp = year + '-01-01T00:00:00.000Z';
      const row = plantingSchema.parse({
        ...patch,
        id: area.id,
        createdAt: timestamp,
        updatedAt: timestamp,
        deletedAt: null,
      });
      const tasks = scheduleFor(garden, round.plant, row, []).create.map((t) => ({
        title: t.title,
        date: String(t.dueDate),
      }));
      const prep = prepFor(row);
      if (prep) tasks.push({ title: 'Prepare bed', date: prep.date });
      tasks.sort((a, b) => a.date.localeCompare(b.date));
      return { ...round, quantity: patch.quantity!, tasks };
    } catch (e) {
      if (!result.errors.length)
        errors.push(e instanceof Error ? e.message : 'Check planting dates and spacing.');
      return { ...round, quantity: 0, tasks: [] };
    }
  });
  if (rounds.length !== 3 && !errors.length) errors.push('Three crops are required for this plan.');
  if (rounds.length === 3) {
    const period = { start: rounds[0]!.plan.start, end: rounds[2]!.end };
    const replaced = area.blocks?.seasons[year]?.[index]?.plantingIds ?? [];
    for (const row of rows) {
      if (
        row.deletedAt ||
        row.areaId !== area.id ||
        row.status === 'removed' ||
        replaced.includes(row.id)
      )
        continue;
      const plant = plants.get(row.plantId);
      const radius = (row.spacingCmOverride ?? plant?.spacingCm ?? 0) / 2;
      if (
        row.xCm !== null &&
        row.yCm !== null &&
        !intersects(area, index, { x: row.xCm, y: row.yCm }, radius)
      )
        continue;
      const dates = occupancy(row);
      if (overlaps(period, plant?.lifeCycle === 'perennial' && !row.removeDate ? null : dates)) {
        errors.push(
          (row.label || plant?.commonName || 'Existing planting') +
            ' already occupies this space. Choose another block or season.',
        );
        break;
      }
      if (
        plant?.family &&
        plant.family !== 'unknown' &&
        dates &&
        Number(dates.start.slice(0, 4)) >= year - 3 &&
        dates.start < year + '-01-01' &&
        rounds.some((r) => r.plant.family === plant.family)
      )
        warnings.push(
          'Rotation reminder · ' +
            plant.commonName +
            ' grew here in ' +
            dates.start.slice(0, 4) +
            ' and shares a crop family.',
        );
    }
  }
  return {
    template,
    shift,
    rounds,
    warnings: [...new Set(warnings)],
    errors: [...new Set(errors)],
  };
}

// Reopen the actual saved crop rows and task dates, even after a care override.
export function assignedBlocks(context: BlockContext, tasks: Task[]): (BlockPreview | null)[] {
  const { area, year, plants, rows, garden } = context;
  return blockLayout(area).widths.map((_, index) => {
    const assignment = area.blocks?.seasons[year]?.[index];
    if (!assignment) return null;
    const template = templates.find((t) => t.id === assignment.planId);
    if (!template) return null;
    const rounds = assignment.plantingIds.flatMap((id) => {
      const row = rows.find((r) => r.id === id && !r.deletedAt && r.areaId === area.id);
      const plant = row && plants.get(row.plantId);
      if (!row || !plant) return [];
      const prep = prepFor(row);
      const linked = tasks.filter(
        (t) =>
          !t.deletedAt &&
          t.gardenId === garden.id &&
          (t.plantingId === id || (prep && t.ruleKey === prep.key)),
      );
      return [
        {
          plant,
          plan: fromPlanting(row, plant, garden),
          harvest: row.harvestStart ?? '',
          end: row.harvestEnd ?? '',
          quantity: row.quantity,
          tasks: linked
            .map((t) => ({ title: (t.completedAt ? '✓ ' : '') + t.title, date: t.dueDate }))
            .sort((a, b) => a.date.localeCompare(b.date)),
        },
      ];
    });
    return {
      template,
      shift: assignment.shift,
      rounds,
      errors: rounds.length === 3 ? [] : ['A crop is missing from this saved plan.'],
      warnings: [],
    };
  });
}

export type BlockCommand = { widths: number[] } | { index: number; preview: BlockPreview | null };
export async function blockBatch(context: BlockContext, command: BlockCommand): Promise<Edit[]> {
  const { area, garden, year, plants } = context;
  const current = await db.areas.get(area.id);
  if (
    !current ||
    current.deletedAt ||
    current.updatedAt !== area.updatedAt ||
    JSON.stringify(current.blocks) !== JSON.stringify(area.blocks)
  )
    throw Error('This bed changed. Review the layout again.');
  const { widths, lengthCm, layouts } = blockLayout(current);
  if ('widths' in command) {
    const next = command.widths;
    if (hasPlans(current)) throw Error('Clear assigned plans before changing block widths.');
    if (
      !layouts[next.length - 1] ||
      next.some((w) => !Number.isFinite(w) || (next.length > 1 && w < 59.999)) ||
      Math.abs(next.reduce((a, b) => a + b, 0) - lengthCm) > 0.01
    )
      throw Error('Check the block widths against the bed length.');
    return [{ table: 'areas', id: area.id, patch: { blocks: { widths: next, seasons: {} } } }];
  }
  const { index, preview } = command;
  if (!widths[index]) throw Error('Choose a block in this bed.');
  const seasons = { ...current.blocks?.seasons };
  const slots = [...(seasons[year] ?? widths.map(() => null))];
  const old = slots[index];
  const rows = await db.plantings.where('areaId').equals(area.id).toArray();
  const edits: PlantingEdit[] = [];
  for (const id of old?.plantingIds ?? []) {
    const row = rows.find((r) => r.id === id);
    if (!row || row.deletedAt) continue;
    if (row.updatedAt !== context.rows.find((r) => r.id === id)?.updatedAt)
      throw Error('A crop changed. Reopen this block before replacing it.');
    edits.push({ id, table: 'plantings', patch: { deletedAt: new Date().toISOString() } });
  }
  slots[index] = null;
  if (preview) {
    const fresh = { ...context, area: current, rows };
    const checked = previewBlock(fresh, index, preview.template, preview.shift);
    if (checked.errors.length) throw Error(checked.errors[0]);
    const successionGroupId = newId();
    const plantingIds = checked.rounds.map((round) => {
      const id = newId();
      edits.push({
        table: 'plantings',
        id,
        patch: { ...group(fresh, index, round), successionGroupId },
      });
      return id;
    });
    slots[index] = { planId: checked.template.id, shift: checked.shift, plantingIds };
  }
  if (slots.some(Boolean)) seasons[year] = slots;
  else delete seasons[year];
  const { changes } = await scheduleBatch(garden, plants, edits, true);
  return [{ table: 'areas', id: area.id, patch: { blocks: { widths, seasons } } }, ...changes];
}
