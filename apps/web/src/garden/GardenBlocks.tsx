import { useMemo, useState } from 'react';
import { useGardenTasks } from '@sproutscout/local-db';
import { ArrowLeft } from 'lucide-react';
import { BlockView } from './BlockView.js';
import { templates } from './blockPlans.js';
import { blockLayout, hasPlans } from './blockGeometry.js';
import {
  assignedBlocks,
  blockBatch,
  previewBlock,
  type BlockContext,
  type BlockCommand,
} from './blockBatch.js';
import { change, HistoryTools } from './history.js';

export default function GardenBlocks(
  props: BlockContext & { metric: boolean; close: () => void; initialIndex: number },
) {
  const { area, garden, rows, plants, metric } = props;
  const [year, setYear] = useState(props.year);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tasks = useGardenTasks(garden.id);
  const context = useMemo(
    () => ({ garden, area, year, rows, plants }),
    [garden, area, year, rows, plants],
  );
  const assigned = useMemo(() => assignedBlocks(context, tasks ?? []), [context, tasks]);
  const choices = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof previewBlock>[]>();
    return (index: number, shift: number) => {
      const key = index + '/' + shift;
      if (!cache.has(key))
        cache.set(
          key,
          templates.map((t) => previewBlock(context, index, t, shift)),
        );
      return cache.get(key)!;
    };
  }, [context]);
  async function commit(command: BlockCommand) {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      const label =
        'widths' in command
          ? 'Block layout saved'
          : 'Block ' +
            'ABCD'[command.index] +
            (command.preview ? ' · ' + command.preview.template.name : ' cleared');
      await change(label, () => blockBatch(context, command));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this block. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="studio block-workspace">
      <div className="bar">
        <button onClick={props.close} disabled={busy}>
          <ArrowLeft aria-hidden="true" size={17} />
          {area.name}
        </button>
        <HistoryTools />
      </div>

      {tasks ? (
        <BlockView
          {...{ area, garden, year, metric, assigned, choices, busy, error }}
          {...blockLayout(area)}
          initialIndex={props.initialIndex}
          locked={hasPlans(area)}
          onYear={(value) => {
            setError('');
            setYear(value);
          }}
          onLayout={(widths) => commit({ widths })}
          onApply={(index, preview) => commit({ index, preview })}
        />
      ) : (
        <p role="status">Loading block plans…</p>
      )}
    </section>
  );
}
