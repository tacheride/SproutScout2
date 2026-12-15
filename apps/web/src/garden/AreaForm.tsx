import { useState } from 'react';
import { inchesToCm, cmToInches } from '@sproutscout/core';
import { areaKindSchema, areaShapeKindSchema, sunSchema } from '@sproutscout/shared';
import type { AreaDraft } from '@sproutscout/local-db';

export const sunlight = {
  unknown: 'Not listed',
  full: 'Full sun',
  part_sun: 'Part sun',
  part_shade: 'Part shade',
  shade: 'Shade',
};
export function AreaForm({
  initial,
  metric,
  save,
  back,
  submit = 'Save area',
}: {
  initial?: AreaDraft;
  metric: boolean;
  save: (area: AreaDraft) => Promise<void>;
  back: () => void;
  submit?: string;
}) {
  const [shape, setShape] = useState(initial?.shape ?? 'rect');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unit = metric ? 'cm' : 'ft';
  const width =
    initial?.widthCm ??
    initial?.diameterCm ??
    Math.max(...(initial?.pointsCm ?? []).map((p) => p.x), 121.92);
  const height =
    initial?.heightCm ?? Math.max(...(initial?.pointsCm ?? []).map((p) => p.y), 243.84);
  const display = (n: number) => +(metric ? n : cmToInches(n) / 12).toFixed(4);
  return (
    <form
      className="garden-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const text = (key: string) => String(data.get(key) ?? '').trim();
        const cm = (key: string) =>
          metric ? Number(text(key)) : inchesToCm(Number(text(key)) * 12);
        const w = cm('width'),
          h = cm('height');
        if (!text('name')) {
          setError('Name this area.');
          return;
        }
        setBusy(true);
        try {
          await save({
            name: text('name'),
            kind: areaKindSchema.parse(text('kind')),
            shape,
            sun: sunSchema.parse(text('sun')),
            widthCm: shape === 'rect' ? w : null,
            heightCm: shape === 'rect' ? h : null,
            diameterCm: shape === 'circle' ? w : null,
            pointsCm:
              shape === 'polygon'
                ? [
                    { x: 0, y: 0 },
                    { x: w, y: 0 },
                    { x: w, y: h / 2 },
                    { x: w / 2, y: h / 2 },
                    { x: w / 2, y: h },
                    { x: 0, y: h },
                  ]
                : null,
            xCm: initial?.xCm ?? 0,
            yCm: initial?.yCm ?? 0,
            rotationDeg: initial?.rotationDeg ?? 0,
            notes: text('notes') || null,
          });
        } catch (cause) {
          setError(
            cause instanceof Error && cause.name === 'QuotaExceededError'
              ? 'This browser is out of storage. Free up space and try again.'
              : 'Could not save on this device. Check that your browser allows site storage and try again.',
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Area name
        <input
          name="name"
          required
          maxLength={60}
          placeholder="Sunny bed"
          defaultValue={initial?.name}
        />
      </label>
      <div className="pair">
        <label>
          Type
          <select name="kind" defaultValue={initial?.kind}>
            {areaKindSchema.options.map((k) => (
              <option value={k} key={k}>
                {k[0]?.toUpperCase() + k.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Shape
          <select
            value={shape}
            onChange={(e) => setShape(areaShapeKindSchema.parse(e.target.value))}
          >
            <option value="rect">Rectangle</option>
            <option value="circle">Circle</option>
            <option value="polygon">L-shaped</option>
          </select>
        </label>
      </div>
      <div className="pair">
        <label>
          {shape === 'circle' ? 'Diameter' : 'Width'} ({unit})
          <input
            required
            type="number"
            min="0.01"
            step="any"
            name="width"
            defaultValue={display(width)}
          />
        </label>
        {shape !== 'circle' && (
          <label>
            Length ({unit})
            <input
              required
              type="number"
              min="0.01"
              step="any"
              name="height"
              defaultValue={display(height)}
            />
          </label>
        )}
      </div>
      <label>
        Sun exposure
        <select name="sun" defaultValue={initial?.sun}>
          {sunSchema.options.map((k) => (
            <option key={k} value={k}>
              {sunlight[k]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Notes
        <input name="notes" defaultValue={initial?.notes ?? ''} placeholder="Optional" />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button type="button" onClick={back}>
          Back
        </button>
        <button className="primary" disabled={busy}>
          {submit}
        </button>
      </div>
    </form>
  );
}
