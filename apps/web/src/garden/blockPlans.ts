import { sunMismatch } from '@sproutscout/core';
import { isoDateSchema, sunSchema, type Area, type Garden } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { formatPlantingDepth, seedingMethodLabel } from '../seedDetails.js';
import type { BlockRound, BlockTemplate, Sequence } from './blockTypes.js';
import { monthNumber, shiftDay, zoneWindows, type Schedule } from './dates.js';
import { editStep, growingSteps, newPlan } from './growing.js';
import { plantingDates } from './growingTasks.js';

type Crop = {
  slug: string;
  mode: 'seed' | 'direct';
  springOffset?: number;
  seedLead?: number;
};

const radish = 'french-breakfast-radish';
const lettuce = 'loose-leaf-green-grand-rapids';
const spinach = 'spinach';
const fallLettuce: Crop = { slug: lettuce, mode: 'seed', seedLead: 21 };
type Recipe = BlockTemplate & { rounds: [Crop, Crop, Crop] };

const recipes: Recipe[] = [
  {
    id: 'tomato-season',
    name: 'Tomato season',
    minWidthCm: 3 * 30.48,
    crops: ['Radishes', 'Tomatoes', 'Lettuce'],
    note: 'Stake tomatoes at transplant. Start lettuce indoors before clearing the vines.',
    rounds: [
      { slug: radish, mode: 'direct', springOffset: -35 },
      { slug: 'cherokee-purple', mode: 'seed', springOffset: 23 },
      fallLettuce,
    ],
  },
  {
    id: 'salad-garden',
    name: 'Salad garden',
    minWidthCm: 1.5 * 30.48,
    crops: ['Lettuce', 'Bush beans', 'Spinach'],
    note: 'Sow beans after the lettuce comes out. Clear the bed before sowing spinach.',
    rounds: [
      { slug: lettuce, mode: 'seed', springOffset: -24, seedLead: 21 },
      { slug: 'maxibel', mode: 'direct', springOffset: 35 },
      { slug: spinach, mode: 'direct' },
    ],
  },
  {
    id: 'summer-crunch',
    name: 'Summer crunch',
    minWidthCm: 2 * 30.48,
    crops: ['Peas', 'Cucumbers', 'Kale'],
    note: 'Reuse the pea trellis for cucumbers. Start kale indoors while cucumbers are producing.',
    rounds: [
      { slug: 'sugar-snap', mode: 'direct', springOffset: -42 },
      { slug: 'little-leaf-cucumber', mode: 'seed', springOffset: 31 },
      { slug: 'red-russian-kale', mode: 'seed', seedLead: 28 },
    ],
  },
  {
    id: 'colorful-roots',
    name: 'Colorful roots',
    minWidthCm: 2 * 30.48,
    crops: ['Carrots', 'Beets', 'Radishes'],
    note: 'Direct sow all three crops. Clear old roots between rounds.',
    rounds: [
      { slug: 'paris-market-carrot', mode: 'direct', springOffset: -35 },
      { slug: 'chioggia-beet', mode: 'direct', springOffset: 37 },
      { slug: radish, mode: 'direct' },
    ],
  },
  {
    id: 'squash-greens',
    name: 'Squash & greens',
    minWidthCm: 4 * 30.48,
    crops: ['Spinach', 'Squash', 'Lettuce'],
    note: 'Give the squash room to spread. Start fall lettuce under cover.',
    rounds: [
      { slug: spinach, mode: 'direct', springOffset: -35 },
      {
        slug: 'yellow-summer-squash-early-prolific-straightneck',
        mode: 'seed',
        springOffset: 30,
        seedLead: 20,
      },
      fallLettuce,
    ],
  },
  {
    id: 'kitchen-herbs',
    name: 'Kitchen herbs',
    minWidthCm: 45.72,
    crops: ['Cilantro', 'Basil', 'Arugula'],
    note: 'Harvest cilantro before it flowers. Pinch basil tips regularly, then sow arugula as the weather cools.',
    rounds: [
      { slug: 'cilantro', mode: 'direct', springOffset: -14 },
      { slug: 'spicy-globe-basil', mode: 'seed', springOffset: 21, seedLead: 35 },
      { slug: 'arugula-rocket', mode: 'direct' },
    ],
  },
  {
    id: 'pickle-patch',
    name: 'Pickle patch',
    minWidthCm: 60.96,
    crops: ['Dill', 'Cucumbers', 'Radishes'],
    note: 'Freeze spring dill for pickling. Put up a trellis when you sow the cucumbers.',
    rounds: [
      { slug: 'fernleaf-dill', mode: 'direct', springOffset: 0 },
      { slug: 'boston-pickling', mode: 'direct', springOffset: 28 },
      { slug: 'french-breakfast-radish', mode: 'direct' },
    ],
  },
  {
    id: 'sweet-peppers',
    name: 'Sweet peppers',
    minWidthCm: 60.96,
    crops: ['Spinach', 'Bell peppers', 'Turnips'],
    note: 'Start peppers indoors while spinach grows. Support the fruiting stems and clear them before sowing turnips.',
    rounds: [
      { slug: 'spinach', mode: 'direct', springOffset: -35 },
      { slug: 'purple-beauty-bell-pepper', mode: 'seed', springOffset: 24, seedLead: 56 },
      { slug: 'hakurei-turnip', mode: 'direct' },
    ],
  },
  {
    id: 'purple-pods',
    name: 'Purple pods',
    minWidthCm: 45.72,
    crops: ['Carrots', 'Bush beans', 'Arugula'],
    note: 'Sow all three rounds in place. Pull the carrots first and pick the purple beans while the pods are tender.',
    rounds: [
      { slug: 'paris-market-carrot', mode: 'direct', springOffset: -35 },
      { slug: 'royal-burgundy-bush-bean', mode: 'direct', springOffset: 35 },
      { slug: 'arugula-rocket', mode: 'direct' },
    ],
  },
  {
    id: 'stir-fry',
    name: 'Stir-fry garden',
    minWidthCm: 60.96,
    crops: ['Spinach', 'Eggplant', 'Bok choy'],
    note: 'Stake the eggplant at transplant. Start bok choy indoors before the last eggplant harvest.',
    rounds: [
      { slug: 'spinach', mode: 'direct', springOffset: -35 },
      { slug: 'japanese-purple-pickling', mode: 'seed', springOffset: 24, seedLead: 56 },
      { slug: 'bok-choy-joi-choi', mode: 'seed', seedLead: 21 },
    ],
  },
  {
    id: 'zucchini-basket',
    name: 'Zucchini basket',
    minWidthCm: 91.44,
    crops: ['Radishes', 'Zucchini', 'Spinach'],
    note: 'Sow each crop directly. Leave the center open for zucchini and pick it often while the fruits are small.',
    rounds: [
      { slug: 'french-breakfast-radish', mode: 'direct', springOffset: -28 },
      { slug: 'zucchini-partenon', mode: 'direct', springOffset: 24 },
      { slug: 'spinach', mode: 'direct' },
    ],
  },
  {
    id: 'peas-pesto',
    name: 'Peas & pesto',
    minWidthCm: 60.96,
    crops: ['Peas', 'Basil', 'Lettuce'],
    note: 'Take down the pea trellis before transplanting basil. Start fall lettuce indoors as you harvest basil for pesto.',
    rounds: [
      { slug: 'sugar-snap', mode: 'direct', springOffset: -42 },
      { slug: 'genovese-basil', mode: 'seed', springOffset: 28, seedLead: 35 },
      { slug: 'loose-leaf-green-grand-rapids', mode: 'seed', seedLead: 21 },
    ],
  },
  {
    id: 'okra-harvest',
    name: 'Okra harvest',
    minWidthCm: 60.96,
    crops: ['Turnips', 'Okra', 'Cilantro'],
    note: 'Direct sow okra after the soil warms. Pick pods young, then clear the tall stalks for fall cilantro.',
    rounds: [
      { slug: 'hakurei-turnip', mode: 'direct', springOffset: -28 },
      { slug: 'carmine-splendor', mode: 'direct', springOffset: 35 },
      { slug: 'cilantro', mode: 'direct' },
    ],
  },
];

export const templates: BlockTemplate[] = recipes;

const pickingDays = 14;
const fallBufferDays = 8;

function later(...dates: string[]) {
  return dates.reduce((latest, date) => (date > latest ? date : latest), '');
}

function positive(value: number | null) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function cropRecommendations(plant: CatalogPlant, mode: Crop['mode'], summer: boolean) {
  const notes: string[] = [];
  const method = mode === 'direct' ? 'direct' : 'transplant';
  const preferred = plant.seedingMethod;
  const differentMethod = preferred && preferred !== 'either' && preferred !== method;
  if (differentMethod) {
    const planned = mode === 'direct' ? 'Direct sow' : 'Start indoors';
    notes.push(`Catalog method · ${seedingMethodLabel[preferred]}. Block method · ${planned}.`);
  }
  if (plant.plantingDepthCm) {
    const where = mode === 'seed' ? ' indoors' : ' in the bed';
    const depth = formatPlantingDepth(plant.plantingDepthCm);
    notes.push(differentMethod ? `Seed depth · ${depth}.` : `Sow ${depth} deep${where}.`);
  }
  switch (plant.growthHabit?.toLowerCase()) {
    case 'pole':
      notes.push('Set up a trellis before planting.');
      break;
    case 'vining':
      notes.push('Leave room for vines or train them on a suitable support.');
      break;
    case 'indeterminate':
      notes.push('Install a sturdy stake or cage at transplant.');
      break;
  }
  if (summer && plant.heatTolerant) notes.push('Heat tolerant for the summer round.');
  if (!summer && plant.coldTolerant) notes.push('Cold tolerant for the cool-season round.');
  return notes.length ? `${plant.commonName} · ${notes.join(' ')}` : '';
}

export function sequence(
  template: BlockTemplate,
  year: number,
  shift: number,
  garden: Garden,
  area: Area,
  plants: Map<string, CatalogPlant>,
): Sequence {
  const rounds: BlockRound[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const recipe = recipes.find((recipe) => recipe.id === template.id);
  const spring = isoDateSchema.safeParse(year + '-' + garden.lastSpringFrost).data;
  const fall = isoDateSchema.safeParse(year + '-' + garden.firstFallFrost).data;
  if (!recipe) errors.push('Choose a garden block plan.');
  if (!spring || !fall) errors.push('Set both frost dates in your garden profile.');
  if (spring && fall && fall <= spring)
    errors.push('First fall frost must be after last spring frost.');
  if (!Number.isInteger(shift) || shift % 7 !== 0)
    errors.push('Shift planting dates in whole weeks.');
  if (!recipe || !spring || !fall || errors.length) return { rounds, errors, warnings };

  warnings.push('Estimated dates use catalog maturity and a 14-day picking window.');
  if (area.sun === 'unknown') warnings.push('Set the bed’s sun exposure to check crop fit.');
  let previousEnd = '';
  let unknownSun = false;
  for (const [index, crop] of recipe.rounds.entries()) {
    const name = recipe.crops[index]!;
    const plant = plants.get(crop.slug);
    if (plant?.kind !== 'variety') {
      errors.push(`The catalog variety for ${name.toLowerCase()} is unavailable.`);
      break;
    }
    if (!positive(plant.spacingCm))
      errors.push(`${plant.commonName} needs spacing to fit this block.`);
    if (!positive(plant.daysToMaturity)) {
      errors.push(`${plant.commonName} needs days to maturity to estimate harvest.`);
      break;
    }
    const sun = sunSchema.safeParse(plant.sun).data ?? 'unknown';
    unknownSun ||= sun === 'unknown';
    if (sunMismatch(sun, area.sun)) {
      const exposure = sun === 'full' ? 'full sun' : sun.replace('_', ' ');
      errors.push(`${plant.commonName} needs ${exposure}.`);
    }
    const isFall = index === 2;
    const duration = Math.round(plant.daysToMaturity!) + pickingDays - 1;
    const calendar = zoneWindows(plant, garden.hardinessZone);
    const window = crop.mode === 'direct' ? calendar?.directSow : calendar?.transplant;
    const month = monthNumber(window?.start);
    const opening = month ? year + '-' + String(month).padStart(2, '0') + '-01' : '';
    const offset =
      crop.mode === 'direct'
        ? plant.sowDirectDaysRelativeLastFrost
        : plant.transplantDaysAfterLastFrost;
    const cropDate =
      typeof offset === 'number' && Number.isFinite(offset)
        ? shiftDay(spring, Math.round(offset))
        : '';
    const warm = (index === 1 && recipe.id !== 'colorful-roots') || plant.frostTolerant === false;
    const safeStart = warm ? shiftDay(spring, 1) : '';
    const preferred = isFall
      ? shiftDay(fall, -duration - fallBufferDays)
      : shiftDay(spring, crop.springOffset!);
    const baseStart = later(
      preferred,
      isFall ? '' : later(cropDate, opening),
      safeStart,
      previousEnd ? shiftDay(previousEnd, 1) : '',
    );
    previousEnd = shiftDay(baseStart, duration);
    const start = shiftDay(baseStart, shift);
    const estimatedEnd = shiftDay(previousEnd, shift);
    if (start.slice(0, 4) !== String(year) || estimatedEnd.slice(0, 4) !== String(year)) {
      errors.push(`${plant.commonName} falls outside the selected season.`);
      break;
    }
    if (start < safeStart || (!isFall && cropDate && start < cropDate && warm)) {
      errors.push(`${plant.commonName} starts before its spring frost timing.`);
    }
    if (estimatedEnd >= fall) {
      errors.push(`${plant.commonName} finishes at or after the first fall frost (${fall}).`);
    }
    if (isFall) {
      warnings.push(
        'The fall planting date is estimated from frost and maturity. The catalog may only list spring windows.',
      );
    } else if (!opening && !cropDate) {
      warnings.push(
        `${plant.commonName} uses an estimated planting window relative to last spring frost.`,
      );
    }

    const reference = newPlan(plant, garden, String(year), crop.mode);
    const seedLead =
      (isFall ? crop.seedLead : (reference.growing!.seedLead ?? crop.seedLead)) ?? null;
    let plan: Schedule = {
      ...reference,
      start,
      source: isFall
        ? 'Block estimate · First fall frost and days to maturity'
        : 'Block estimate · Last spring frost and catalog timing',
      growing: { ...reference.growing!, seedLead },
    };
    if (index && rounds.at(-1)!.end >= shiftDay(start, -7)) {
      plan = editStep(plan, 'bed_prep', shiftDay(rounds.at(-1)!.end, 1));
    }
    // The preview shows differences from catalog windows before the existing Apply action.
    const timing = growingSteps(plan, plant, garden);
    if (timing.warning && timing.error) plan = editStep(plan, 'plant', start);
    if (timing.warning && !isFall) warnings.push(plant.commonName + ' · ' + timing.warning);
    const { error } = growingSteps(plan, plant, garden);
    if (error) {
      errors.push(plant.commonName + ' · ' + error);
      break;
    }
    const recommendation = cropRecommendations(plant, crop.mode, index === 1);
    if (recommendation) warnings.push(recommendation);
    const saved = plantingDates(plan, plant, garden);
    rounds.push({ plant, plan, harvest: saved.harvestStart!, end: saved.harvestEnd! });
  }
  if (unknownSun) warnings.push('Some catalog varieties have no sun requirement listed.');
  return { rounds, errors, warnings };
}
