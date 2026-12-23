import { GrowingPlan } from './GrowingPlan.js';
import { fromPlanting, growingSteps } from './growing.js';
import { plantingDates } from './growingTasks.js';
import { planDates, type Schedule } from './dates.js';
import { SunHint } from './SunHint.js';
import { useId, useMemo, useState, type FocusEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { useDrag } from '@use-gesture/react';
import { usePlantingTasks } from '@sproutscout/local-db';
import { isoDateSchema, plantingMethodSchema, type Sun, type Planting } from '@sproutscout/shared';
import { addDays, format, parseISO } from 'date-fns';
import { ChevronDown, ChevronUp, Copy, Move, Trash2, X } from 'lucide-react';
import { categoryLabel, formatSpacing } from '../catalog-client.js';
import { PlantArt } from '../PlantArt.js';
import type { Marker } from './scene.js';
import './inspector.css';

type Neighbor = { name: string; reason: string | null };

export interface Inspection {
  companions: Neighbor[];
  antagonists: Neighbor[];
  rotationWarnings: string[];
  missingData: string[];
}

interface InspectorProps {
  garden: import('@sproutscout/shared').Garden;
  exposure: Sun;
  marker: Marker;
  rotation: React.ReactNode;
  feedback: Inspection;
  metric: boolean;
  onClose: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onMove: () => void;
  patch: (fields: Partial<Planting>) => Promise<void>;
}

const snapPoints = ['peek', 'half', 'full'] as const;
const conflictIcons = { Crowded: '▲', Antagonist: '×', Outside: '↗', Good: '✓', Unknown: '?' };
const methodLabels = {
  direct: 'Direct sow',
  transplant: 'Transplant',
  perennial_set: 'Set perennial',
};
const dateFields = {
  sowIndoorDate: 'Indoor sow date',
  sowDate: 'Sow date',
  transplantDate: 'Transplant date',
  harvestStart: 'Harvest start',
  harvestEnd: 'Harvest end',
  removeDate: 'Removal date',
} as const satisfies Partial<Record<keyof Planting, string>>;
const dateKeys = Object.keys(dateFields) as (keyof typeof dateFields)[];
const displayDate = (date: string) => format(parseISO(date), 'MMM d, yyyy');

function CalendarDate({ date }: { date: string }) {
  return <time dateTime={date}>{displayDate(date)}</time>;
}

function DateEditor({
  label,
  date,
  onChange,
}: {
  label: string;
  date: Planting['sowDate'];
  onChange: (date: Planting['sowDate']) => void;
}) {
  function update(value: string) {
    if (!value) onChange(null);
    else {
      const parsed = isoDateSchema.safeParse(value);
      if (parsed.success) onChange(parsed.data);
    }
  }

  return (
    <div className="inspector-date-edit">
      <label>
        {label}
        <input
          type="date"
          value={date ?? ''}
          onChange={(event) => update(event.currentTarget.value)}
        />
      </label>
      <div role="group" aria-label={`Adjust ${label.toLowerCase()}`}>
        {[-7, -1, 1, 7].map((days) => (
          <button
            key={days}
            type="button"
            disabled={!date}
            aria-label={`${label} ${Math.abs(days)} ${Math.abs(days) === 1 ? 'day' : 'days'} ${days < 0 ? 'earlier' : 'later'}`}
            onClick={() => date && update(format(addDays(parseISO(date), days), 'yyyy-MM-dd'))}
          >
            {days < 0 ? '−' : '+'}
            {Math.abs(days)}d
          </button>
        ))}
      </div>
    </div>
  );
}

function GeneratedTasks({ id }: { id: string }) {
  const tasks = usePlantingTasks(id);
  const generated = useMemo(
    () =>
      tasks
        ?.filter((row) => row.plantingId === id && !row.deletedAt && row.source === 'generated')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [id, tasks],
  );
  return (
    <section className="inspector-section">
      <h3>Generated tasks</h3>
      {!generated ? (
        <p role="status">Loading tasks…</p>
      ) : generated.length ? (
        <ul className="inspector-tasks">
          {generated.map((task) => (
            <li key={task.id}>
              <span>
                {task.completedAt && <span aria-label="Completed">✓ </span>}
                {task.title}
              </span>
              <CalendarDate date={task.dueDate} />
            </li>
          ))}
        </ul>
      ) : (
        <p>No generated tasks for this planting.</p>
      )}
    </section>
  );
}

function Nearby({ label, neighbors }: { label: string; neighbors: Neighbor[] }) {
  return (
    <section className="inspector-section">
      <h3>{label}</h3>
      {neighbors.length ? (
        <ul className="inspector-nearby">
          {neighbors.map(({ name, reason }, index) => (
            <li key={`${name}-${index}`}>
              <strong>{name}</strong>
              {reason && <p>{reason}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p>None nearby.</p>
      )}
    </section>
  );
}

function InspectorSheet({
  garden,
  marker,
  exposure,
  feedback,
  rotation,
  metric,
  onClose,
  onCopy,
  onRemove,
  onMove,
  patch,
}: InspectorProps) {
  const [draft, setDraft] = useState<Schedule>();
  const [height, setHeight] = useState(0);
  const [quantity, setQuantity] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [error, setError] = useState('');
  const titleId = useId();
  const bodyId = useId();
  const { row, plant, ghost, dormant, conflict } = marker;
  const start = row.transplantDate ?? row.sowDate;
  const end = row.removeDate ?? row.harvestEnd;
  const snap = snapPoints[height];
  const changeHeight = (step: number) =>
    setHeight((current) => Math.min(2, Math.max(0, current + step)));
  const bind = useDrag(
    ({ last, movement: [, dy] }) => {
      if (last && Math.abs(dy) >= 28) changeHeight(dy > 0 ? -1 : 1);
    },
    { axis: 'y', filterTaps: true, pointer: { keys: false } },
  );

  async function save(fields: Partial<Planting>) {
    setError('');
    try {
      await patch(fields);
    } catch {
      setError('Could not update this planting. Try the edit again.');
    }
  }

  function saveQuantity(event: FocusEvent<HTMLInputElement>) {
    const value = event.currentTarget.valueAsNumber;
    if (Number.isSafeInteger(value) && value > 0) {
      if (value !== row.quantity) void save({ quantity: value });
    } else setError('Enter a whole quantity of one or more.');
    setQuantity(null);
  }

  const spacing = row.spacingCmOverride ?? plant.spacingCm;
  return (
    <aside
      className="bed-inspector"
      data-snap={snap}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="inspector-header">
        <div className="inspector-identity" {...bind()}>
          <span className="inspector-grip" aria-hidden="true" />
          <PlantArt plant={plant.slug} size={38} />
          <div>
            <h2 id={titleId}>{row.label || plant.commonName}</h2>
            <div className="inspector-range">
              {start && <CalendarDate date={start} />}
              {start && end && ' – '}
              {!start && end && 'Until '}
              {end && <CalendarDate date={end} />}
              {!start && !end && 'Dates not set'}
            </div>
          </div>
        </div>
        <div className="inspector-header-tools">
          {height === 1 && (
            <button
              className="icon"
              type="button"
              aria-label="Collapse inspector"
              aria-controls={bodyId}
              onClick={() => changeHeight(-1)}
            >
              <ChevronDown aria-hidden="true" />
            </button>
          )}
          <button
            className="icon"
            type="button"
            aria-label={height === 2 ? 'Collapse inspector' : 'Expand inspector'}
            aria-controls={bodyId}
            aria-expanded={height > 0}
            onClick={() => changeHeight(height === 2 ? -1 : 1)}
          >
            {height === 2 ? <ChevronDown aria-hidden="true" /> : <ChevronUp aria-hidden="true" />}
          </button>
          <button type="button" className="icon" aria-label="Close inspector" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className="inspector-summary">
        <span className="inspector-conflict" data-conflict={conflict}>
          <span aria-hidden="true">{conflictIcons[conflict]}</span> {conflict}
        </span>
        {ghost ? <span>Inactive</span> : dormant && <span>Dormant</span>}
        {feedback.rotationWarnings.length > 0 && <span>⚠ Rotation warning</span>}
      </div>
      {marker.hints.length > 0 && <small className="schedule-hint">? {marker.hints[0]}</small>}
      <SunHint need={plant.sun} exposure={exposure} />
      <div className="inspector-actions" role="group" aria-label="Planting actions">
        <button type="button" onClick={onMove}>
          <Move aria-hidden="true" /> Move
        </button>
        <button type="button" onClick={onCopy}>
          <Copy aria-hidden="true" /> Copy
        </button>
        <button type="button" onClick={onRemove}>
          <Trash2 aria-hidden="true" /> Remove
        </button>
      </div>
      {error && (
        <p className="inspector-error" role="alert">
          {error}
        </p>
      )}
      <div id={bodyId} className="inspector-body" hidden={height === 0}>
        {height > 0 && (
          <>
            <section className="inspector-section inspector-edit">
              <h3>Planting details</h3>
              {(row.sowDate || row.transplantDate) &&
                (draft ? (
                  <>
                    <GrowingPlan {...{ garden, plant }} plan={draft} onChange={setDraft} />
                    <button
                      disabled={
                        !planDates(draft, plant) || !!growingSteps(draft, plant, garden).error
                      }
                      onClick={() =>
                        void patch(plantingDates(draft, plant, garden))
                          .then(() => setDraft(undefined))
                          .catch(() => setError('Check your plan and try again.'))
                      }
                    >
                      Review changes
                    </button>
                    <button onClick={() => setDraft(undefined)}>Close plan</button>
                  </>
                ) : (
                  <button onClick={() => setDraft(fromPlanting(row, plant, garden))}>
                    Review growing plan
                  </button>
                ))}
              <div className="inspector-method-row">
                <label>
                  Method
                  <select
                    disabled={!!row.growing}
                    value={row.method}
                    onChange={(event) =>
                      void save({ method: plantingMethodSchema.parse(event.currentTarget.value) })
                    }
                  >
                    {plantingMethodSchema.options.map((method) => (
                      <option value={method} key={method}>
                        {methodLabels[method]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Quantity
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={quantity ?? row.quantity}
                    onChange={(event) => setQuantity(event.currentTarget.value)}
                    onBlur={saveQuantity}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                  />
                </label>
              </div>
              <label>
                Notes
                <textarea
                  value={notes ?? row.notes ?? ''}
                  rows={2}
                  onChange={(event) => setNotes(event.currentTarget.value)}
                  onBlur={(event) => {
                    const value = event.currentTarget.value || null;
                    if (value !== row.notes) void save({ notes: value });
                    setNotes(null);
                  }}
                />
              </label>
              {dateKeys
                .filter((key) => !row.growing || (key === 'removeDate' && !!row.harvestStart))
                .map((field) => (
                  <DateEditor
                    key={field}
                    label={dateFields[field]}
                    date={row[field]}
                    onChange={(value) => {
                      if (value !== row[field]) void save({ [field]: value });
                    }}
                  />
                ))}
            </section>
            {marker.hints.length > 0 && (
              <section className="inspector-section">
                <h3>Missing schedule details</h3>
                {marker.hints.map((h) => (
                  <p key={h}>{h}</p>
                ))}
                <Link to="/plants/$slug" params={{ slug: plant.slug }}>
                  Edit plant care
                </Link>
                <Link to="/onboarding">Garden frost dates</Link>
              </section>
            )}
            <GeneratedTasks id={row.id} />
            {feedback.rotationWarnings.length > 0 && (
              <section className="inspector-section">
                <h3>Rotation</h3>
                {rotation}
              </section>
            )}
          </>
        )}
        {height === 2 && (
          <>
            <section className="inspector-section">
              <h3>{plant.commonName}</h3>
              {plant.botanicalName && (
                <p>
                  <i>{plant.botanicalName}</i>
                </p>
              )}
              <dl className="inspector-plant-facts">
                <dt>Spacing</dt>
                <dd>
                  {metric && spacing !== null
                    ? `${Number(spacing.toFixed(1))} cm`
                    : formatSpacing(spacing).replace(' in spacing', ' in')}
                </dd>
                <dt>Maturity</dt>
                <dd>
                  {plant.daysToMaturity === null ? 'Not listed' : `${plant.daysToMaturity} days`}
                </dd>
                <dt>Life cycle</dt>
                <dd>
                  {plant.lifeCycle === 'unknown' ? 'Not listed' : categoryLabel(plant.lifeCycle)}
                </dd>
                <dt>Sun</dt>
                <dd>{plant.sun === 'unknown' ? 'Not listed' : categoryLabel(plant.sun)}</dd>
              </dl>
              <Link to="/plants/$slug" params={{ slug: plant.slug }}>
                Open plant details
              </Link>
            </section>
            <Nearby label="Companions" neighbors={feedback.companions} />
            <Nearby label="Antagonists" neighbors={feedback.antagonists} />
            {feedback.missingData.length > 0 && (
              <section className="inspector-section">
                <h3>Missing placement data</h3>
                <ul>
                  {feedback.missingData.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

export function Inspector(props: InspectorProps) {
  return <InspectorSheet key={props.marker.row.id} {...props} />;
}
