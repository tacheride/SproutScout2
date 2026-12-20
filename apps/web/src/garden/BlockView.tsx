import { useState, type ButtonHTMLAttributes, type CSSProperties } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Leaf,
  Minus,
  PanelsTopLeft,
  Plus,
  Sprout,
  Sun,
} from 'lucide-react';
import { PlantArt } from '../PlantArt.js';
import type { BlockPreview, BlockTemplate, BlockViewProps, PreviewRound } from './blockTypes.js';
import './blocks.css';

const seasons = [
  { label: 'Spring', icon: Sprout, key: 'spring' },
  { label: 'Summer', icon: Sun, key: 'summer' },
  { label: 'Fall', icon: Leaf, key: 'fall' },
] as const;
const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });
const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const sunLabels = {
  full: 'Full sun',
  part_sun: 'Part sun',
  part_shade: 'Part shade',
  shade: 'Shade',
  unknown: '',
};

function dateLabel(date: string) {
  const value = new Date(date);
  return Number.isNaN(value.getTime()) ? date : shortDate.format(value);
}

function dimensions(width: number, depth: number, metric: boolean) {
  const unit = metric ? 1 : 30.48;
  return (
    decimal.format(width / unit) + ' × ' + decimal.format(depth / unit) + (metric ? ' cm' : ' ft')
  );
}

function span(width: number, metric: boolean) {
  return decimal.format(width / (metric ? 1 : 30.48)) + (metric ? ' cm' : ' ft');
}

function label(index: number) {
  return 'Block ' + String.fromCharCode(65 + index);
}

function Button({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={'block-button ' + (className ?? '')} {...props} />;
}

function plantName(
  round: PreviewRound | undefined,
  template: BlockTemplate | undefined,
  season: number,
) {
  return round?.plant.commonName ?? template?.crops[season];
}

function Plot({
  name,
  count,
  editing,
  width,
  ...props
}: {
  name: string | undefined;
  count: number;
  editing: boolean;
  width: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  if (!name) {
    return (
      <Button className="block-plot block-plot-empty" {...props}>
        <span className="block-add-icon">
          <Plus aria-hidden="true" />
        </span>
        {editing ? width : 'Add plan'}
      </Button>
    );
  }
  const cols = Math.ceil(Math.sqrt(count));
  return (
    <Button
      className="block-plot"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${Math.ceil(count / cols)}, minmax(0, 1fr))`,
      }}
      {...props}
    >
      {Array.from({ length: count }, (_, index) => (
        <PlantArt key={index} plant={name} />
      ))}
    </Button>
  );
}

function indoorDate(round: PreviewRound) {
  return round.plan.method === 'transplant'
    ? round.tasks.find((task) => /start seeds|sow.*indoor/i.test(task.title))?.date
    : undefined;
}

function PlanTiming({ rounds }: { rounds: PreviewRound[] }) {
  if (!rounds.length) return null;
  const dates = rounds
    .flatMap((round) => [indoorDate(round), round.plan.start, round.end])
    .filter((date): date is string => !!date && Number.isFinite(Date.parse(date)))
    .sort();
  const firstMonth = new Date((dates[0] ?? '').slice(0, 7) + '-01');
  const endMonth = new Date((dates.at(-1) ?? '').slice(0, 7) + '-01');
  endMonth.setUTCMonth(endMonth.getUTCMonth() + 1);
  const monthCount =
    (endMonth.getUTCFullYear() - firstMonth.getUTCFullYear()) * 12 +
    endMonth.getUTCMonth() -
    firstMonth.getUTCMonth();
  const interval = Math.max(1, Math.ceil(monthCount / 6));
  const offset = (date: string | Date) =>
    ((new Date(date).getTime() - firstMonth.getTime()) * 100) /
    Math.max(1, endMonth.getTime() - firstMonth.getTime());
  const bar = (from: string, to: string): CSSProperties => ({
    left: offset(from) + '%',
    width: Math.max(0.6, offset(to) - offset(from)) + '%',
  });
  const ticks = Array.from(
    { length: dates.length ? Math.ceil(monthCount / interval) : 0 },
    (_, index) => {
      const month = new Date(firstMonth);
      month.setUTCMonth(month.getUTCMonth() + index * interval);
      const next = new Date(month);
      next.setUTCMonth(next.getUTCMonth() + 1);
      return { month: monthLabel.format(month), left: (offset(month) + offset(next)) / 2 + '%' };
    },
  );
  return (
    <>
      <div className="block-box">
        {!!ticks.length && (
          <div className="block-axis" aria-hidden="true">
            {ticks.map(({ month, left }) => (
              <span key={left} style={{ left }}>
                {month}
              </span>
            ))}
          </div>
        )}
        {rounds.map((round, index) => {
          const indoor = indoorDate(round);
          return (
            <div className="block-timing" key={round.plan.start + round.plant.slug + index}>
              <span className="block-art">
                <PlantArt plant={round.plant.commonName} />
              </span>
              <div>
                <div className="block-row">
                  <b>{round.plant.commonName}</b>
                  <small>
                    {[round.plan.start, round.end].filter(Boolean).map(dateLabel).join(' – ') ||
                      'Dates unavailable'}
                  </small>
                </div>
                {round.plan.start && round.end && (
                  <div className="block-track" aria-hidden="true">
                    {indoor && (
                      <span className="block-indoor" style={bar(indoor, round.plan.start)} />
                    )}
                    <span
                      className={'block-outdoor-' + seasons[index]?.key}
                      style={bar(round.plan.start, round.end)}
                    />
                  </div>
                )}
                <small>
                  {round.quantity} {round.quantity === 1 ? 'plant' : 'plants'}
                  {indoor
                    ? ' · Start indoors ' + dateLabel(indoor)
                    : round.plan.start
                      ? (round.plan.method === 'transplant' ? ' · Transplant ' : ' · Direct sow ') +
                        dateLabel(round.plan.start)
                      : ''}
                </small>
                {round.harvest && (
                  <small>
                    Est. harvest {dateLabel(round.harvest)} – {dateLabel(round.end)}
                  </small>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <small className="block-legend">Striped · Indoors &nbsp;&nbsp; Solid · In the bed</small>
    </>
  );
}

function ScheduledTasks({ rounds }: { rounds: PreviewRound[] }) {
  const tasks = rounds.flatMap((round) => round.tasks).sort((a, b) => a.date.localeCompare(b.date));
  if (!tasks.length) return null;
  return (
    <details className="block-tasks">
      <summary>View scheduled tasks</summary>
      <ul>
        {tasks.map((task, index) => (
          <li key={task.date + task.title + index}>
            <time dateTime={task.date}>
              <strong>{dateLabel(task.date)}</strong>
            </time>
            <span>{task.title}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function BlockView({
  area,
  metric,
  garden,
  year,
  onYear,
  widths,
  layouts,
  lengthCm,
  depthCm,
  assigned,
  choices,
  onLayout,
  onApply,
  locked,
  busy,
  error,
  initialIndex,
}: BlockViewProps) {
  const [selected, setSelected] = useState(initialIndex ?? 0);
  const [season, setSeason] = useState(1);
  const [draft, setDraft] = useState<number[] | null>(null);
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState(false);
  const [previewId, setPreviewId] = useState<string>();
  const [shift, setShift] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const activeWidths = draft ?? widths;
  const index = Math.max(0, Math.min(selected, activeWidths.length - 1));
  const block = label(index);
  const width = activeWidths[index] ?? lengthCm;
  const current = assigned[index];
  const candidates = !draft && (library || !current || previewId) ? choices(index, shift) : [];
  const preview = candidates.find(({ template }) => template.id === previewId);
  const shown = preview ?? current;
  const showLibrary = !draft && !preview && (library || !current);
  const matches = candidates.filter(({ template, rounds }) =>
    [template.name, ...template.crops, ...rounds.map((r) => r.plant.commonName)].some((value) =>
      value.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const readyCount = matches.filter(({ errors }) => errors.length === 0).length;
  const mainTitle =
    area.bedType === 'raised' ? 'Raised bed' : area.bedType === 'ground' ? 'In-ground bed' : '';
  const context = [mainTitle, sunLabels[area.sun]].filter(Boolean);
  const metadata = [dimensions(lengthCm, depthCm, metric), ...context].join(' · ');
  const yearText = String(year).padStart(4, '0');
  const frost = [
    garden.hardinessZone && 'Zone ' + garden.hardinessZone,
    garden.lastSpringFrost && 'Last frost ' + dateLabel(yearText + '-' + garden.lastSpringFrost),
    garden.firstFallFrost && 'First frost ' + dateLabel(yearText + '-' + garden.firstFallFrost),
  ].filter(Boolean);
  const columnStyle = {
    gridTemplateColumns: activeWidths.map((value) => `minmax(0, ${value}fr)`).join(' '),
  };
  const step = metric ? 30 : 30.48;
  const minWidth = 60;
  const canSave = Boolean(
    draft &&
    !locked &&
    (draft.length !== widths.length ||
      draft.some((value, at) => Math.abs(value - widths[at]!) > 0.001)),
  );

  function resetPanel() {
    setQuery('');
    setLibrary(false);
    setPreviewId(undefined);
    setShift(0);
    setConfirmClear(false);
  }

  function chooseBlock(next: number) {
    setSelected(next);
    resetPanel();
  }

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
    if (!draft) return;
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

  async function saveLayout() {
    if (!draft || !canSave) return;
    if (await onLayout(draft)) {
      setSelected(index);
      setDraft(null);
      resetPanel();
    }
  }

  async function applyPlan(plan: BlockPreview | null) {
    if (await onApply(index, plan)) resetPanel();
  }

  return (
    <section className="garden-blocks" aria-label="Garden Blocks" aria-busy={busy}>
      <div className="block-heading">
        <div>
          <h1>Garden Blocks</h1>
          <small>{metadata}</small>
        </div>
        <Button
          disabled={busy || (!draft && layouts.length <= 1)}
          onClick={() => {
            if (draft) setSelected(Math.min(selected, widths.length - 1));
            setDraft(draft ? null : [...widths]);
            resetPanel();
          }}
        >
          {!draft && <PanelsTopLeft aria-hidden="true" />}
          {draft ? 'Cancel' : 'Edit blocks'}
        </Button>
      </div>
      <div className="block-year" role="group" aria-label="Plan year">
        <Button
          aria-label="Previous plan year"
          disabled={busy || year <= 1}
          onClick={() => {
            onYear(year - 1);
            resetPanel();
          }}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <strong>{year}</strong>
        <Button
          aria-label="Next plan year"
          disabled={busy || year >= 9999}
          onClick={() => {
            onYear(year + 1);
            resetPanel();
          }}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <div className="block-segments" role="group" aria-label="View season">
        {seasons.map(({ label: name, icon: Icon }, at) => (
          <Button key={name} aria-pressed={season === at} onClick={() => setSeason(at)}>
            <Icon aria-hidden="true" />
            {name}
          </Button>
        ))}
      </div>
      <div
        className={'block-wood' + (area.shape === 'circle' ? ' block-circle' : '')}
        style={{ ...columnStyle, aspectRatio: Math.max(1, Math.min(3.5, lengthCm / depthCm)) }}
      >
        {activeWidths.map((value, at) => {
          const plan = (at === index && preview) || assigned[at];
          const round = plan?.rounds[season];
          const crop = plan?.template.crops[season] ?? round?.plant.commonName;
          const size = span(value, metric);
          return (
            <Plot
              key={at}
              aria-pressed={at === index}
              aria-label={
                label(at) + ', ' + dimensions(value, depthCm, metric) + ', ' + (crop ?? 'open')
              }
              onClick={() => chooseBlock(at)}
              disabled={busy}
              name={crop}
              editing={Boolean(draft)}
              width={size}
              count={Math.max(1, Math.min(15, round?.quantity ?? 4))}
            />
          );
        })}
      </div>
      <div className="block-labels" style={columnStyle}>
        {activeWidths.map((value, at) => {
          const plan = (at === index && preview) || assigned[at];
          return (
            <Button
              key={at}
              aria-pressed={at === index}
              disabled={busy}
              onClick={() => chooseBlock(at)}
            >
              {String.fromCharCode(65 + at)} ·{' '}
              {draft ? span(value, metric) : (plan?.template.crops[season] ?? 'Open')}
            </Button>
          );
        })}
      </div>
      <small className="block-map-note">Icons show crops. Quantities use catalog spacing.</small>
      <div className="block-panel">
        {!!error && (
          <p className="block-stripe block-warning" role="alert">
            {error}
          </p>
        )}
        {draft ? (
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
              onClick={() => void saveLayout()}
            >
              Save layout
            </Button>
          </>
        ) : (
          <>
            <div className="block-row">
              <div>
                <div className="block-caption">
                  {block} · {dimensions(width, depthCm, metric)}
                  {preview && ' · Preview'}
                </div>
                <h3>{showLibrary ? 'Choose a plan' : shown?.template.name}</h3>
              </div>
              {showLibrary ? (
                current ? (
                  <Button onClick={resetPanel}>Back to block</Button>
                ) : (
                  <small>{readyCount} can be applied</small>
                )
              ) : (
                <Button
                  onClick={() => {
                    resetPanel();
                    setLibrary(true);
                  }}
                >
                  {preview ? 'All plans' : 'Change plan'}
                </Button>
              )}
            </div>
            {showLibrary ? (
              <div className="block-box">
                <input
                  className="block-search"
                  type="search"
                  placeholder="Find a plan, crop or variety"
                  aria-label="Find a plan, crop or variety"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {matches
                  .sort((a, b) => Number(!!a.errors.length) - Number(!!b.errors.length))
                  .map((choice) => (
                    <Button
                      key={choice.template.id}
                      className="block-choice"
                      disabled={busy}
                      onClick={() => {
                        setShift(choice.template.id === current?.template.id ? current.shift : 0);
                        setPreviewId(choice.template.id);
                      }}
                    >
                      <span className="block-art">
                        <PlantArt
                          plant={plantName(choice.rounds[season], choice.template, season) ?? ''}
                        />
                      </span>
                      <span>
                        {choice.template.name}
                        <small>{choice.template.crops.join(' → ')}</small>
                        <small
                          className={
                            'block-choice-status' + (choice.errors.length ? ' block-warning' : '')
                          }
                        >
                          {choice.template.id === current?.template.id
                            ? 'Current plan'
                            : width + 0.001 < choice.template.minWidthCm
                              ? 'Needs ' + span(choice.template.minWidthCm, metric) + ' of width'
                              : choice.errors.length
                                ? 'Review plan requirements'
                                : 'Fits · Three crops'}
                        </small>
                      </span>
                      <ChevronRight aria-hidden="true" />
                    </Button>
                  ))}
                {!matches.length && (
                  <p className="block-unavailable" role="status">
                    No matching plans. <Button onClick={() => setQuery('')}>Clear search</Button>
                  </p>
                )}
              </div>
            ) : (
              shown && (
                <>
                  <div className="block-stripe">
                    <b>
                      {!preview
                        ? 'Plan applied'
                        : preview.errors.length
                          ? 'Review plan requirements'
                          : 'Fits this block'}
                    </b>
                    {!!frost.length && <small>{frost.join(' · ')}</small>}
                  </div>
                  {shown.errors.map((warning) => (
                    <p key={warning} className="block-stripe block-warning">
                      {warning}
                    </p>
                  ))}
                  <PlanTiming rounds={shown.rounds} />
                  {shown.warnings.length > 0 && (
                    <aside className="block-estimates">
                      {shown.warnings.map((message) => (
                        <p key={message}>{message}</p>
                      ))}
                    </aside>
                  )}
                  {preview && (
                    <div className="block-row block-adjust">
                      <b>Shift planting dates</b>
                      <div className="block-adjust-controls">
                        <Button
                          disabled={busy || shift <= -7}
                          aria-label="One week earlier"
                          onClick={() => setShift(shift - 7)}
                        >
                          <Minus aria-hidden="true" />
                        </Button>
                        <strong aria-live="polite">
                          {shift > 0 ? '+' : ''}
                          {shift} d
                        </strong>
                        <Button
                          disabled={busy || shift >= 21}
                          aria-label="One week later"
                          onClick={() => setShift(shift + 7)}
                        >
                          <Plus aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}
                  <p className="block-note">{shown.template.note}</p>
                  <ScheduledTasks rounds={shown.rounds} />
                  {preview ? (
                    <>
                      {current && !preview.errors.length && (
                        <p className="block-stripe block-warning">
                          Replacing changes all three crops and pending reminders. Completed, edited
                          and snoozed tasks are kept.
                        </p>
                      )}
                      {shift !== 0 &&
                        (preview.errors.length > 0 || preview.warnings.length > 0) && (
                          <Button disabled={busy} onClick={() => setShift(0)}>
                            Use suggested dates
                          </Button>
                        )}
                      {width + 0.001 < preview.template.minWidthCm && layouts.length > 1 ? (
                        <Button
                          className="block-main"
                          disabled={busy}
                          onClick={() => {
                            setDraft([...widths]);
                            resetPanel();
                          }}
                        >
                          Resize blocks
                        </Button>
                      ) : (
                        <Button
                          className="block-main"
                          disabled={busy || preview.errors.length > 0}
                          onClick={() => void applyPlan(preview)}
                        >
                          {current ? 'Replace plan in ' : 'Apply plan to '}
                          {block}
                        </Button>
                      )}
                    </>
                  ) : confirmClear ? (
                    <>
                      <p className="block-stripe block-warning">
                        Clearing removes these plantings and their pending reminders. Completed,
                        edited and snoozed tasks stay in your history.
                      </p>
                      <div className="block-actions">
                        <Button disabled={busy} onClick={() => void applyPlan(null)}>
                          Clear {block}
                        </Button>
                        <Button disabled={busy} onClick={() => setConfirmClear(false)}>
                          Keep plan
                        </Button>
                      </div>
                    </>
                  ) : (
                    <Button disabled={busy} onClick={() => setConfirmClear(true)}>
                      Clear plan from {block}
                    </Button>
                  )}
                </>
              )
            )}
          </>
        )}
      </div>
    </section>
  );
}
