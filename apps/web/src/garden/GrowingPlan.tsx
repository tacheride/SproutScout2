import { useId, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  CalendarPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Fence,
  Leaf,
  Plus,
  Repeat2,
  ScanSearch,
  ShoppingBasket,
  Shovel,
  Sprout,
  Sun,
  Undo2,
} from 'lucide-react';
import { isoDateSchema, type Garden } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import {
  formatGerminationTemperature,
  formatPlantingDepth,
  seedingMethodLabel,
} from '../seedDetails.js';
import { shiftDay, type Schedule } from './dates.js';
import {
  addStep,
  changeMethod,
  editStep,
  growingSteps,
  movePlan,
  newPlan,
  toggleStep,
} from './growing.js';
import './growing-plan.css';

type Step = ReturnType<typeof growingSteps>['steps'][number];
const stepIcons: Record<string, typeof Leaf> = {
  seed_start: Sprout,
  check_germination: ScanSearch,
  bed_prep: Shovel,
  harden_off: Sun,
  plant: Leaf,
  support: Fence,
  care: Repeat2,
  harvest: ShoppingBasket,
  clear: Shovel,
  inspect: ScanSearch,
};

function shortDate(date: string, showYear = false) {
  return format(parseISO(date), showYear ? 'MMM d, yyyy' : 'MMM d');
}

function stepDate(step: Step, year: string) {
  if (!step.date) return 'Needs date';
  const first = shortDate(step.date, step.date.slice(0, 4) !== year);
  if (!step.end || step.end === step.date) return first;
  const showEndYear = step.end.slice(0, 4) !== year;
  const last =
    !showEndYear && step.date.slice(0, 7) === step.end.slice(0, 7)
      ? format(parseISO(step.end), 'd')
      : shortDate(step.end, showEndYear);
  return first + '–' + last;
}

export function GrowingPlan({
  plant,
  garden,
  plan,
  onChange,
}: {
  plant: CatalogPlant;
  garden: Garden;
  plan: Schedule;
  onChange: (plan: Schedule) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState<string | null>(null);
  const [prior, setPrior] = useState<{ before: Schedule; after: Schedule }>();
  const [adding, setAdding] = useState(false);
  const { steps, warning, error, methods, confirmCrop, zoneOpening, confirmSeed } = growingSteps(
    plan,
    plant,
    garden,
  );
  const year = plan.start.slice(0, 4);
  const active = steps.filter((step) => !step.skipped).length;
  const undo = prior?.after === plan ? prior.before : undefined;
  const dateMoved = Boolean(undo?.start && plan.start && undo.start !== plan.start);
  const previousSteps = undo && dateMoved ? growingSteps(undo, plant, garden).steps : [];
  const dateLabel =
    plan.method === 'transplant'
      ? 'Transplant date'
      : plan.method === 'perennial_set'
        ? 'Set-out date'
        : 'Direct sow date';
  const canAdd = (plan.growing?.extra.length ?? 0) < 12;
  const seedStep =
    plan.growing?.mode === 'seed' ? 'seed_start' : plan.method === 'direct' ? 'plant' : null;
  const depth = plant.plantingDepthCm && formatPlantingDepth(plant.plantingDepthCm);
  const germinationTemperature =
    plant.germinationTemperatureC && formatGerminationTemperature(plant.germinationTemperatureC);

  function change(next: Schedule) {
    if (next === plan) return;
    setPrior({ before: plan, after: next });
    onChange(next);
  }

  function move(date: string) {
    if (date !== plan.start && isoDateSchema.safeParse(date).success) {
      change(movePlan(plan, plant, garden, date));
    }
  }

  function reset(key: string) {
    const next = editStep(plan, key, null);
    if (key !== 'plant') {
      change(next);
      return;
    }
    const suggested = newPlan(plant, garden, plan.season ?? year, plan.growing?.mode);
    change({ ...next, start: suggested.start, source: suggested.source });
  }

  return (
    <section className="growing-plan" aria-labelledby={id + '-season'}>
      <div className="growing-methods" role="group" aria-label="Growing method">
        {methods.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === plan.growing?.mode}
            onClick={() => {
              if (value === plan.growing?.mode) return;
              setOpen(null);
              change(changeMethod(plan, plant, garden, value));
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {plant.seedingMethod && plan.method !== 'perennial_set' && (
        <small className="growing-method-note">
          Catalog planting method · {seedingMethodLabel[plant.seedingMethod]}
        </small>
      )}
      <div className="growing-anchor">
        <div className="growing-row">
          <strong>{dateLabel}</strong>
          {plan.start ? (
            <div className="growing-week">
              <button
                type="button"
                aria-label="One week earlier"
                onClick={() => move(shiftDay(plan.start, -7))}
              >
                <ChevronLeft size={19} aria-hidden="true" />
              </button>
              <time dateTime={plan.start}>{shortDate(plan.start)}</time>
              <button
                type="button"
                aria-label="One week later"
                onClick={() => move(shiftDay(plan.start, 7))}
              >
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <input
              type="date"
              aria-label={dateLabel}
              value=""
              onChange={(event) => move(event.target.value)}
            />
          )}
        </div>
        <div aria-live="polite">
          {plan.source && <small>{plan.source}</small>}
          {undo && dateMoved && (
            <small>
              {shortDate(undo.start, undo.start.slice(0, 4) !== year)} → {shortDate(plan.start)}
            </small>
          )}
          {warning && (
            <p className="growing-warning">
              <strong>Timing warning.</strong> {warning}
            </p>
          )}
          {error && (
            <p className="growing-error">
              <strong>Schedule error.</strong> {error}
            </p>
          )}
        </div>
        {confirmSeed && (
          <button
            className="growing-action"
            type="button"
            onClick={() =>
              change(editStep(plan, 'seed_start', steps.find((s) => s.key === 'seed_start')!.date))
            }
          >
            Keep indoor date
          </button>
        )}
        {confirmCrop && (
          <button className="growing-action" type="button" onClick={() => move(zoneOpening)}>
            Use window opening
          </button>
        )}
        {confirmCrop && (
          <button
            className="growing-action"
            type="button"
            onClick={() => change(movePlan(plan, plant, garden, plan.start))}
          >
            Use crop date
          </button>
        )}
        {undo && (
          <button
            className="growing-action"
            type="button"
            onClick={() => {
              onChange(undo);
              setPrior(undefined);
            }}
          >
            <Undo2 size={15} aria-hidden="true" /> Undo change
          </button>
        )}
      </div>
      {!plant.daysToMaturity && !plan.growing?.dates.harvest && (
        <label className="growing-row">
          Planned removal
          <input
            type="date"
            value={plan.end}
            onChange={(e) => change(editStep(plan, 'clear', e.target.value || null))}
          />
        </label>
      )}
      <div className="growing-row growing-heading">
        <h2 id={id + '-season'}>Your season</h2>
        <small aria-live="polite">
          {active} {active === 1 ? 'task' : 'tasks'}
          {year && ' · ' + year}
        </small>
      </div>
      <ul className="growing-steps">
        {steps.map((step) => {
          const expanded = open === step.key;
          const Icon = stepIcons[step.key] ?? CalendarPlus;
          const fixed = plan.growing && Object.hasOwn(plan.growing.dates, step.key);
          const date = stepDate(step, year);
          const panel = id + '-' + step.key;
          const previous = previousSteps.find(({ key }) => key === step.key);
          return (
            <li key={step.key} data-skipped={step.skipped}>
              <button
                className="growing-step"
                type="button"
                aria-expanded={expanded}
                aria-controls={panel}
                onClick={() => setOpen(expanded ? null : step.key)}
              >
                <span className="growing-step-icon" data-step={step.key}>
                  <Icon size={17} aria-hidden="true" />
                </span>
                <span className="growing-step-copy">
                  {step.title}
                  <small>
                    {step.skipped ? 'Skipped' : fixed ? 'Your date · Fixed' : step.note}
                  </small>
                </span>
                {step.date ? (
                  <time dateTime={step.date}>{date}</time>
                ) : (
                  <span className="growing-undated">{date}</span>
                )}
                <ChevronDown className="growing-chevron" size={15} aria-hidden="true" />
              </button>
              <div className="growing-step-details" id={panel} hidden={!expanded}>
                {step.detail && <p>{step.detail}</p>}
                {step.key === seedStep && depth && <p>Sow {depth} deep.</p>}
                {step.key === seedStep && germinationTemperature && (
                  <p>Germination temperature · {germinationTemperature}</p>
                )}
                {previous && (previous.date !== step.date || previous.end !== step.end) && (
                  <p>
                    {stepDate(previous, year)} → {date}
                  </p>
                )}
                <div className="growing-controls">
                  {!step.skipped && (step.editable || step.key === 'plant') && (
                    <input
                      type="date"
                      aria-label={'Edit ' + step.title + ' date'}
                      value={step.date}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (step.key === 'plant') move(value);
                        else if (value !== step.date && isoDateSchema.safeParse(value).success) {
                          change(editStep(plan, step.key, value));
                        }
                      }}
                    />
                  )}
                  {fixed && !step.skipped && (
                    <button
                      className="growing-action"
                      type="button"
                      onClick={() => reset(step.key)}
                    >
                      Use suggestion
                    </button>
                  )}
                  {step.optional && (
                    <button
                      className="growing-action"
                      type="button"
                      onClick={() => change(toggleStep(plan, step.key))}
                    >
                      {step.skipped ? 'Restore task' : 'Skip task'}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {!adding && (
        <button
          className="growing-action growing-add"
          type="button"
          disabled={!canAdd}
          onClick={() => setAdding(true)}
        >
          <Plus size={17} aria-hidden="true" />{' '}
          {canAdd ? 'Add custom task' : 'Custom task limit reached'}
        </button>
      )}
      {adding && (
        <form
          className="growing-custom"
          aria-label="Add custom task"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const title = String(data.get('title') ?? '').trim();
            const date = String(data.get('date') ?? '');
            if (!title || !canAdd || !isoDateSchema.safeParse(date).success) return;
            change(addStep(plan, title, date));
            setAdding(false);
          }}
        >
          <label>
            Task name
            <input
              autoFocus
              name="title"
              required
              maxLength={40}
              pattern={'.*\\S.*'}
              placeholder="Check tomato cage"
            />
          </label>
          <label>
            Task date
            <input name="date" type="date" required defaultValue={plan.start} />
          </label>
          <div className="growing-controls">
            <button className="growing-action" type="button" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button className="growing-action" type="submit">
              Add to schedule
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
