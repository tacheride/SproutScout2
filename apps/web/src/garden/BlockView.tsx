import { useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, PanelsTopLeft, Plus } from 'lucide-react';
import { PlantArt } from '../PlantArt.js';
import type { BlockPreview, BlockTemplate, BlockViewProps, PreviewRound } from './blockTypes.js';
import './blocks.css';
import { BlockLayoutEditor } from './BlockLayoutEditor.js';
import { Button, dimensions, label, span, Plot } from './BlockControls.js';
import { PlanTiming, ScheduledTasks, dateLabel, seasons } from './BlockTiming.js';

const sunLabels = {
  full: 'Full sun',
  part_sun: 'Part sun',
  part_shade: 'Part shade',
  shade: 'Shade',
  unknown: '',
};

function plantName(
  round: PreviewRound | undefined,
  template: BlockTemplate | undefined,
  season: number,
) {
  return round?.plant.commonName ?? template?.crops[season];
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

  async function saveLayout() {
    if (!draft) return;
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
          <BlockLayoutEditor
            {...{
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
            }}
          />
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
