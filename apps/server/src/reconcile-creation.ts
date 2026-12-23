import { isDeepStrictEqual } from 'node:util';
import { stableRecordId } from '@sproutscout/core/recurrence';
import type { PushOp as Op, StoredRow } from './garden-operations.js';
import { journalEntrySchema } from '@sproutscout/shared';

type Data = StoredRow['data'];

export function generationKey(data: Data) {
  if (data.source !== 'generated' || !data.ruleKey || data.deletedAt) return;
  if (!data.plantingId && data.type !== 'bed_prep') return;
  return JSON.stringify([data.gardenId, data.plantingId ?? data.areaId, data.ruleKey]);
}

// A concurrent initial PUT is not an edit. Append an explicit correction to
// the log so even the author, who already acknowledged its own clock, converges.
export function reconcileCreation(
  op: Op,
  previous: StoredRow | undefined,
  duplicateRule: boolean,
): Op | undefined {
  if (op.kind !== 'put') return;
  const prior = previous?.data;
  const patch: Data = {};
  if (duplicateRule) {
    patch.deletedAt = op.patch.updatedAt;
  } else if (prior) {
    if (
      op.table === 'tasks' &&
      ['generated', 'weather', 'recurring'].includes(String(prior.source)) &&
      op.patch.source === prior.source
    ) {
      for (const [key, value] of Object.entries(op.patch)) {
        if (!isDeepStrictEqual(value, prior[key])) patch[key] = prior[key];
      }
      if (
        prior.type === 'bed_prep' &&
        !prior.deletedAt &&
        !prior.completedAt &&
        !prior.userEdited &&
        !prior.snoozedUntil &&
        typeof op.patch.dueDate === 'string' &&
        op.patch.dueDate < String(prior.dueDate)
      )
        patch.dueDate = op.patch.dueDate;
    } else if (
      op.table === 'journal_entries' &&
      prior.harvestTaskId &&
      prior.harvestTaskId === op.patch.harvestTaskId
    ) {
      const saved = journalEntrySchema.parse(prior);
      const incoming = journalEntrySchema.safeParse({
        ...op.patch,
        deletedAt: op.patch.deletedAt ?? null,
      });
      if (!incoming.success) return;
      const desired: Data = { ...prior };
      if (!saved.deletedAt) {
        const other = incoming.data;
        const weights = [
          ...new Set(
            [
              ...(saved.conflictingWeightsG ?? []),
              saved.harvestWeightG,
              other.harvestWeightG,
            ].filter((g): g is number => typeof g === 'number'),
          ),
        ];
        desired.harvestWeightG = saved.harvestWeightG ?? other.harvestWeightG;
        if (weights.length > 1) desired.conflictingWeightsG = weights;
        desired.photoIds = [...new Set([...saved.photoIds, ...other.photoIds])];
      }
      for (const [key, value] of Object.entries(desired)) {
        if (
          !isDeepStrictEqual(value, prior[key]) ||
          (Object.hasOwn(op.patch, key) && !isDeepStrictEqual(value, op.patch[key]))
        )
          patch[key] = value;
      }
    }
  }
  if (!Object.keys(patch).length) return;
  // Sort just after the competing field writes, before the next logical tick.
  const latest = Object.keys(patch).reduce((max, key) => {
    const clock = previous?.clocks[key];
    return clock && clock > max ? clock : max;
  }, op.hlc);
  const deviceId = latest.slice(21) + '-merge';
  return {
    id: stableRecordId('merge:' + op.id),
    deviceId,
    hlc: latest.slice(0, 21) + deviceId,
    table: op.table,
    rowId: op.rowId,
    kind: 'patch',
    patch,
  };
}
