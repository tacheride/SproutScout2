import { gardenDayFormatter, startOfGardenDay, effectiveTaskDate } from '@sproutscout/core';
import { useMemo, useRef, useState } from 'react';
import { type HarvestPhotos, completionEdits } from './Completion.js';
import { db, type Batch } from '@sproutscout/local-db';
import { type Task } from '@sproutscout/shared';
import { shiftDay } from '../garden/dates.js';
import { change } from '../garden/history.js';
import { type TaskHousehold } from './TaskPeople.js';

class StaleCompletion extends Error {}

export function useTaskActions(
  timezone: string,
  today: string,
  household: TaskHousehold,
  areaFor: (task: Task) => Task['areaId'],
) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [completing, setCompleting] = useState<Task[]>([]);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const formatter = useMemo(() => gardenDayFormatter(timezone), [timezone]);
  async function save(label: string, edits: Batch, after?: () => void) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await change(label, edits);
      after?.();
    } catch (error) {
      setError(
        error instanceof StaleCompletion
          ? 'A task was already completed or removed. Check the journal before logging another harvest.'
          : 'Could not save changes. Try again.',
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function finish(items: Task[], weights = new Map<string, number>(), photos?: HarvestPhotos) {
    const edits = completionEdits(
      items,
      today,
      areaFor,
      household?.userId ?? null,
      weights,
      photos,
    );
    void save(
      items.length === 1 ? 'Task completed' : `${items.length} tasks completed`,
      async () => {
        const current = await db.tasks.bulkGet(items.map((t) => t.id));
        if (current.some((t) => !t || t.deletedAt || t.completedAt)) throw new StaleCompletion();
        return edits;
      },
      () => {
        setCompleting([]);
        clearSelection();
      },
    );
  }

  function complete(items: Task[]) {
    if (!items.length || saving.current) return;
    if (items.some((task) => task.type === 'harvest')) {
      setError('');
      setCompleting(items);
    } else finish(items);
  }

  function snooze(task: Task) {
    const date = effectiveTaskDate(task, formatter);
    const day = shiftDay(date > today ? date : today, 1);
    const snoozedUntil = startOfGardenDay(day, formatter);
    void save('Task snoozed for a day', [{ table: 'tasks', id: task.id, patch: { snoozedUntil } }]);
  }

  function clearSelection() {
    setSelected(new Set());
    setSelecting(false);
  }

  function toggle(task: Task) {
    setSelecting(true);
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(task.id)) next.delete(task.id);
      else next.add(task.id);
      return next;
    });
  }
  function cancelCompletion() {
    setCompleting([]);
    setError('');
  }
  return {
    selecting,
    startSelection: () => setSelecting(true),
    selected,
    completing,
    busy,
    error,
    complete,
    toggle,
    snooze,
    clearSelection,
    finish,
    cancelCompletion,
  };
}
