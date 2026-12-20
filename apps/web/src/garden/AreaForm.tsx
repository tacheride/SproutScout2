import { presets, type Preset } from './landscape.js';
import { useState } from 'react';
import { inchesToCm, cmToInches } from '@sproutscout/core';
import { areaKindSchema, areaShapeKindSchema, bedTypeSchema, sunSchema } from '@sproutscout/shared';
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
  defaultName,
  allowBedStyle = false,
  metric,
  save,
  back,
  submit = 'Save area',
}: {
  initial?: AreaDraft;
  defaultName?: (kind: Preset) => string;
  allowBedStyle?: boolean;
  metric: boolean;
  save: (area: AreaDraft) => Promise<void>;
  back: () => void;
  submit?: string;
}) {
  const [kind, setKind] = useState(initial?.kind ?? 'bed');
  const preset = defaultName && !initial && kind !== 'bed' ? presets[kind] : undefined;
  const [shape, setShape] = useState(initial?.shape ?? 'rect');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const unit = metric ? 'cm' : 'ft';
  const width =
    preset?.width ??
    initial?.widthCm ??
    initial?.diameterCm ??
    Math.max(...(initial?.pointsCm ?? []).map((p) => p.x), 121.92);
  const height =
    preset?.height ??
    initial?.heightCm ??
    Math.max(...(initial?.pointsCm ?? []).map((p) => p.y), 243.84);
  const display = (n: number) => +(metric ? n : cmToInches(n) / 12).toFixed(4);
  return (
    <form
      className="garden-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const text = (key: string) => String(data.get(key) ?? '').trim();
        const cm = (key: string) =>
          !text(key) && preset
            ? key === 'width'
              ? preset.width
              : preset.height
            : metric
              ? Number(text(key))
              : inchesToCm(Number(text(key)) * 12);
        const w = cm('width'),
          h = cm('height');
        const name =
          text('name') || (preset && kind !== 'bed' ? (defaultName?.(kind) ?? preset.name) : '');
        if (!name) {
          setError('Name this area.');
          return;
        }
        setBusy(true);
        try {
          await save({
            name,
            kind: areaKindSchema.parse(text('kind')),
            bedType:
              kind === 'bed'
                ? allowBedStyle
                  ? bedTypeSchema.parse(text('bedType'))
                  : 'raised'
                : null,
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
            cause instanceof RangeError
              ? cause.message
              : cause instanceof Error && cause.name === 'QuotaExceededError'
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
          required={!preset}
          maxLength={60}
          placeholder={preset?.name ?? 'Sunny bed'}
          defaultValue={initial?.name}
        />
      </label>
      <div className="pair">
        <label>
          Type
          <select
            name="kind"
            value={kind}
            onChange={(e) => {
              const next = areaKindSchema.parse(e.target.value);
              setKind(next);
              if (defaultName && !initial) setShape(next === 'bed' ? 'rect' : presets[next].shape);
            }}
          >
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
      {allowBedStyle && kind === 'bed' && (
        <label>
          Bed style
          <select name="bedType" defaultValue={initial?.bedType ?? 'raised'}>
            <option value="raised">Raised bed</option>
            <option value="ground">Ground bed</option>
          </select>
        </label>
      )}
      <div className="pair" key={defaultName && !initial ? kind : 'fixed'}>
        <label>
          {shape === 'circle' ? 'Diameter' : 'Width'} ({unit})
          <input
            required={!preset}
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
              required={!preset}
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
