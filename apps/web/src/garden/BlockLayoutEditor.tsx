import { Minus, Plus } from 'lucide-react';
import type { BlockViewProps } from './blockTypes.js';
import { Button, dimensions, label, span } from './BlockControls.js';

type LayoutProps = Pick<
  BlockViewProps,
  'metric' | 'widths' | 'layouts' | 'depthCm' | 'locked' | 'busy'
> & {
  draft: number[];
  index: number;
  setDraft: (widths: number[]) => void;
  setSelected: (index: number) => void;
  saveLayout: () => Promise<void>;
};
export function BlockLayoutEditor({
  draft,
  index,
  setDraft,
  setSelected,
  saveLayout,
  widths,
  layouts,
  metric,
  depthCm,
  locked,
  busy,
}: LayoutProps) {
  const step = metric ? 30 : 30.48;
  const minWidth = 60;
  const canSave = Boolean(
    !locked &&
    (draft.length !== widths.length ||
      draft.some((value, at) => Math.abs(value - widths[at]!) > 0.001)),
  );

  function transferNeighbor(values: number[], at: number, direction: -1 | 1) {
    if (direction < 0 && values[at]! - step < minWidth - 0.0001) return undefined;
    return values
      .map((value, position) => ({ value, position }))
      .filter(
        ({ value, position }) =>
          position !== at && (direction < 0 || value - step >= minWidth - 0.0001),
      )
      .sort((left, right) => Math.abs(left.position - at) - Math.abs(right.position - at))[0]
      ?.position;
  }

  function resize(at: number, direction: -1 | 1) {
    const neighbor = transferNeighbor(draft, at, direction);
    if (neighbor === undefined) return;
    setDraft(
      draft.map(
        (value, position) =>
          value +
          (position === at ? step * direction : position === neighbor ? -step * direction : 0),
      ),
    );
    setSelected(at);
  }

  return (
    <>
      <h3>Divide the bed</h3>
      <small>Choose a suggested split, then adjust the widths.</small>
      <div className="block-segments" role="group" aria-label="Suggested layouts">
        {layouts.map((values) => (
          <Button
            key={values.length}
            aria-pressed={draft.length === values.length}
            disabled={busy}
            onClick={() => {
              setDraft([...values]);
              setSelected(Math.min(index, values.length - 1));
            }}
          >
            {values.length === 1 ? 'Whole bed' : values.length + ' blocks'}
          </Button>
        ))}
      </div>
      <div className="block-box">
        {draft.map((value, at) => (
          <div className="block-row block-adjust" key={at}>
            <div>
              <b>{label(at)}</b>
              <small>{dimensions(value, depthCm, metric)}</small>
            </div>
            <div className="block-adjust-controls">
              <Button
                disabled={busy || transferNeighbor(draft, at, -1) === undefined}
                aria-label={'Narrow ' + label(at)}
                onClick={() => resize(at, -1)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <strong>{span(value, metric)}</strong>
              <Button
                disabled={busy || transferNeighbor(draft, at, 1) === undefined}
                aria-label={'Widen ' + label(at)}
                onClick={() => resize(at, 1)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          </div>
        ))}
      </div>
      {locked && (
        <p className="block-stripe block-warning">
          Clear assigned plans in all years before saving a different layout.
        </p>
      )}
      <Button
        className="block-main"
        disabled={busy || !canSave}
        onClick={() => {
          if (canSave) void saveLayout();
        }}
      >
        Save layout
      </Button>
    </>
  );
}
