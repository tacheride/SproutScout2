import { calendarDayDifference } from '@sproutscout/core';
import {
  germinationDaysSchema,
  isoDateSchema,
  type Garden,
  type GrowingSettings,
  type Planting,
} from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { monthNumber, monthRange, shiftDay, zoneWindows, type Schedule } from './dates.js';

type Mode = GrowingSettings['mode'];
const labels = {
  seed: 'Start indoors',
  buy: 'Buy seedlings',
  direct: 'Direct sow',
  perennial: 'Set perennial',
};
const methodsFor = (plant: CatalogPlant, garden: Garden) => {
  const w = zoneWindows(plant, garden.hardinessZone);
  const direct = !!w?.directSow?.start || typeof plant.sowDirectDaysRelativeLastFrost === 'number';
  const transplant =
    !!w?.transplant?.start || typeof plant.transplantDaysAfterLastFrost === 'number';
  const indoor = !!w?.indoorSow?.start || typeof plant.sowIndoorWeeksBeforeFrost === 'number';
  const modes: Mode[] = [];
  if (plant.lifeCycle === 'perennial') modes.push('perennial');
  if (direct) modes.push('direct');
  if (indoor) modes.push('seed');
  if (indoor || transplant) modes.push('buy');
  if (!modes.length) modes.push('direct', 'seed', 'buy');
  return modes.map((value) => ({ value, label: labels[value] }));
};
const month = (s?: string | null) => monthNumber(s) ?? 0;
type Window = ReturnType<typeof zoneWindows>;
function timing(year: string, plant: CatalogPlant, garden: Garden, mode: Mode) {
  const w = zoneWindows(plant, garden.hardinessZone);
  const outdoor = mode === 'direct' ? w?.directSow : w?.transplant;
  const first = month(outdoor?.start);
  const opening = first ? year + '-' + String(first).padStart(2, '0') + '-01' : '';
  const frost = isoDateSchema.safeParse(year + '-' + garden.lastSpringFrost).data;
  const offset =
    mode === 'direct' ? plant.sowDirectDaysRelativeLastFrost : plant.transplantDaysAfterLastFrost;
  const crop = frost && typeof offset === 'number' ? shiftDay(frost, Math.round(offset)) : '';
  const start = crop || opening;
  const indoor = month(w?.indoorSow?.start);
  const indoorYear =
    Number(year) -
    Number(!!start && indoor > Number(start.slice(5, 7)) && month(w?.indoorSow?.end) < indoor);
  const sow =
    frost && typeof plant.sowIndoorWeeksBeforeFrost === 'number'
      ? shiftDay(frost, -Math.round(plant.sowIndoorWeeksBeforeFrost * 7))
      : indoor
        ? indoorYear + '-' + String(indoor).padStart(2, '0') + '-01'
        : '';
  const reason = crop
    ? 'Crop timing · ' +
      Math.abs(Number(offset)) +
      ' days ' +
      (Number(offset) < 0 ? 'before' : 'after') +
      ' last frost (' +
      frost +
      ')'
    : opening
      ? 'Zone ' + garden.hardinessZone + ' · Window opens ' + opening
      : 'No local timing available. Choose a planting date.';
  return { w, outdoor, opening, frost, crop, start, sow, reason };
}
function outside(date: string, w: NonNullable<Window>['transplant'] | undefined) {
  const m = Number(date.slice(5, 7)),
    a = month(w?.start),
    b = month(w?.end);
  return !!(date && a && b) && (a <= b ? m < a || m > b : m < a && m > b);
}
export function newPlan(
  plant: CatalogPlant,
  garden: Garden,
  season: string,
  mode = methodsFor(plant, garden)[0]!.value,
): Schedule {
  const year = season.slice(0, 4);
  const { start, sow, reason } = timing(year, plant, garden, mode);
  const lead = start && sow ? calendarDayDifference(sow, start) : null;
  const germinationDays = germinationDaysSchema.safeParse(plant.daysToGermination).data;
  return {
    season: year,
    method: mode === 'direct' ? 'direct' : mode === 'perennial' ? 'perennial_set' : 'transplant',
    start,
    end: '',
    source: reason,
    growing: {
      mode,
      dates: {},
      skipped: [],
      extra: [],
      seedLead: lead !== null && lead > 0 ? lead : null,
      ...(germinationDays ? { germinationDays } : {}),
    },
  };
}
export function changeMethod(plan: Schedule, plant: CatalogPlant, garden: Garden, value: string) {
  const next = newPlan(plant, garden, plan.season!, value as Mode);
  const old = plan.growing!;
  const result = {
    ...next,
    end: plan.end,
    growing: { ...old, mode: next.growing!.mode, seedLead: next.growing!.seedLead },
  };
  return old.dates.plant ? movePlan(result, plant, garden, old.dates.plant) : result;
}
export function movePlan(
  plan: Schedule,
  plant: CatalogPlant,
  garden: Garden,
  date: string,
): Schedule {
  const year = date.slice(0, 4) || plan.season!;
  const ref = timing(year, plant, garden, plan.growing!.mode);
  return {
    ...editStep(plan, 'plant', date),
    season: year,
    start: date,
    source: 'Your date · ' + ref.reason,
  };
}
export function editStep(plan: Schedule, key: string, date: string | null): Schedule {
  const settings = plan.growing!,
    dates = { ...settings.dates };
  if (date) dates[key] = date;
  else delete dates[key];
  return {
    ...plan,
    ...(key === 'clear' ? { end: date || '' } : {}),
    growing: { ...settings, dates },
  };
}
export function toggleStep(plan: Schedule, key: string) {
  const g = plan.growing!;
  return {
    ...plan,
    growing: {
      ...g,
      skipped: g.skipped.includes(key) ? g.skipped.filter((k) => k !== key) : [...g.skipped, key],
    },
  };
}
export function addStep(plan: Schedule, title: string, date: string) {
  const g = plan.growing!;
  return { ...plan, growing: { ...g, extra: [...g.extra, { title, date }] } };
}
export type Step = {
  key: string;
  title: string;
  date: string;
  end?: string | undefined;
  note: string;
  detail: string;
  skipped: boolean;
  editable: boolean;
  optional: boolean;
};
export function growingSteps(plan: Schedule, plant: CatalogPlant, garden: Garden) {
  const { start, method } = plan,
    g = plan.growing!,
    d = g.dates;
  const { w, outdoor, opening, crop, frost, sow } = timing(plan.season!, plant, garden, g.mode);
  const steps: Step[] = [];
  const warnings: string[] = [];
  let error = !start ? 'Choose an outdoor planting date.' : '';
  const rel = (days: number) => (start ? shiftDay(start, days) : '');
  const zone = (window: NonNullable<Window>['transplant'] | undefined) =>
    monthRange(window) ? 'Zone ' + garden.hardinessZone + ' · ' + monthRange(window) : '';
  function add(
    key: string,
    title: string,
    date: string,
    note: string,
    detail: string,
    optional = true,
    editable = true,
    end?: string,
  ) {
    const skipped = optional && g.skipped.includes(key);
    const selected = key === 'plant' ? start : (d[key] ?? date);
    steps.push({
      key,
      title,
      date: selected,
      end,
      note: d[key] ? 'Your date · Fixed' : note,
      detail,
      skipped,
      editable,
      optional,
    });
    return skipped ? '' : selected;
  }
  let sowDate = g.mode === 'direct' && method === 'direct' ? start : '';
  if (g.mode === 'seed') {
    const seed = add(
      'seed_start',
      'Start seeds indoors',
      g.seedLead !== null && start ? rel(-g.seedLead) : sow,
      zone(w?.indoorSow) || 'Indoor sowing',
      typeof plant.sowIndoorWeeksBeforeFrost === 'number' && frost
        ? plant.sowIndoorWeeksBeforeFrost +
            ' weeks before the last spring frost (' +
            frost +
            '). Suggested ' +
            sow +
            '.'
        : sow
          ? 'Based on the indoor window opening ' + sow + '.'
          : 'Enter an indoor sowing date or add frost timing in plant care.',
      false,
    );
    if (method === 'transplant') sowDate = seed;
    if (!seed) error = 'Choose when to start seeds indoors.';
    else if (start && seed >= rel(g.skipped.includes('harden_off') ? 0 : -7))
      error = 'Start seeds before hardening or transplanting.';
    if (outside(seed, w?.indoorSow)) {
      warnings.push('Indoor start falls outside ' + monthRange(w?.indoorSow) + '.');
      if (!d.seed_start && !d.plant) error = 'Choose an indoor start date to confirm the timing.';
    }
  }
  if (g.germinationDays && isoDateSchema.safeParse(sowDate).success) {
    const { min, max } = g.germinationDays;
    const first = shiftDay(sowDate, min);
    const last = shiftDay(sowDate, max);
    const days = min === max ? String(min) : `${min}–${max}`;
    const dates = first === last ? first : `${first} through ${last}`;
    add(
      'check_germination',
      'Check germination',
      first,
      `${days} days after sowing`,
      `Look for seedlings. Expected germination is ${days} days after sowing (${dates}).`,
      true,
      true,
      d.check_germination || first === last ? undefined : last,
    );
  }
  const prep = add(
    'bed_prep',
    'Prepare bed',
    rel(-7),
    'One reminder per bed',
    'Check soil moisture, clear debris and leave space for supports. Shared by plantings in this bed during the same planting week.',
  );
  if (start && prep > start) error = 'Prepare the bed by planting day.';
  if (method === 'transplant')
    add(
      'harden_off',
      'Harden off',
      rel(-7),
      '7 days before transplant',
      'Gradually introduce seedlings to outdoor conditions. Skip if already acclimated.',
      true,
      false,
      rel(-1),
    );
  add(
    'plant',
    method === 'direct'
      ? 'Direct sow'
      : method === 'transplant'
        ? 'Transplant'
        : 'Set out perennial',
    start,
    zone(outdoor) || 'Outdoor planting',
    plan.source,
    false,
    false,
  );
  if (outside(start, outdoor)) {
    warnings.push('Outside ' + monthRange(outdoor) + '. Zone window opens ' + opening + '.');
    if (crop && !d.plant) error = 'Choose a date to confirm crop timing or the zone window.';
  }
  if (start && frost && start <= frost && method === 'transplant')
    warnings.push('At or before the last spring frost. Check frost risk.');
  if (/Solanum lycopersicum/i.test(plant.botanicalName ?? '')) {
    const support = add(
      'support',
      'Set up supports',
      start,
      'On planting day',
      'Set a stake or cage in place and leave room for the stem to grow.',
    );
    if (support && support < start) error = 'Set up supports on or after planting day.';
  }
  const harvest = d.harvest || (plant.daysToMaturity ? rel(Math.round(plant.daysToMaturity)) : '');
  const end = plan.end || (harvest ? shiftDay(harvest, 13) : '');
  if (start && harvest && harvest < start) error = 'Harvest cannot precede planting.';
  if (end && end < (harvest || start))
    error = 'Choose an end date after planting and on or after first harvest.';
  const stop = harvest || end;
  if (stop && (rel(14) < stop || d.care)) {
    const care = add(
      'care',
      'Check plants',
      rel(14),
      'Every 2 weeks until ' + (harvest ? 'harvest' : 'season end'),
      'Check moisture, growth, pests and supports. Repeat every 14 days before ' + stop + '.',
    );
    if (care && (care < start || care >= stop))
      error = 'Schedule checks from planting until before ' + stop + '.';
  }
  if (!harvest && !plan.end)
    warnings.push(
      'No maturity estimate. Enter a harvest date or choose when this planting leaves the bed.',
    );
  if (harvest || plant.lifeCycle !== 'perennial')
    add(
      'harvest',
      'Harvest',
      harvest,
      plant.daysToMaturity
        ? 'Estimate · ' +
            plant.daysToMaturity +
            ' days from ' +
            (method === 'transplant' ? 'transplant' : 'planting')
        : 'Set a date or add maturity',
      'First harvest is approximate. ' +
        (plan.end ? 'Using your season end.' : 'The estimated picking window lasts 14 days.'),
      false,
      true,
      harvest ? end : undefined,
    );
  if (plant.lifeCycle === 'annual' && end)
    add(
      'clear',
      'Clear bed',
      end,
      'End of picking window',
      'Confirm the crop has finished before clearing. Adjust the end date to keep harvesting.',
    );
  if (plant.lifeCycle === 'perennial' && frost) {
    const first = shiftDay(frost, -14);
    const next = isoDateSchema.safeParse(Number(plan.season) + 1 + frost.slice(4));
    const inspect = first < start ? (next.success ? shiftDay(next.data, -14) : '') : first;
    add(
      'inspect',
      'Inspect perennial',
      inspect,
      'Before spring growth',
      'Check overwintered growth and remove damaged stems.',
      true,
      false,
    );
  }
  g.extra.forEach((e, i) =>
    add('custom' + i, e.title, e.date, 'Custom date', 'This date stays fixed when planting moves.'),
  );
  steps.sort((a, b) => (!a.date ? 1 : !b.date ? -1 : a.date.localeCompare(b.date)));
  return {
    confirmCrop: !!(crop && !d.plant && outside(start, outdoor)),
    zoneOpening: opening,
    confirmSeed: !!(g.mode === 'seed' && !d.seed_start && !d.plant && outside(sow, w?.indoorSow)),
    steps,
    warning: warnings.join(' '),
    error,
    methods: methodsFor(plant, garden),
  };
}
export function fromPlanting(row: Planting, plant: CatalogPlant, garden: Garden) {
  const start = (row.method === 'transplant' ? row.transplantDate : row.sowDate) ?? '';
  const mode =
    row.growing?.mode ??
    (row.method === 'transplant' ? 'seed' : row.method === 'direct' ? 'direct' : 'perennial');
  const plan = newPlan(plant, garden, start, mode);
  plan.start = start;
  plan.source = 'Planned planting · ' + plan.source;
  if (row.growing) plan.growing = row.growing;
  else {
    delete plan.growing!.germinationDays;
    plan.growing!.dates.plant = start;
    if (row.sowIndoorDate) plan.growing!.dates.seed_start = row.sowIndoorDate;
    if (row.harvestStart) plan.growing!.dates.harvest = row.harvestStart;
  }
  plan.end =
    row.growing?.dates.clear ?? (!row.growing ? (row.harvestEnd ?? row.removeDate) : '') ?? '';
  return plan;
}
