import { seedFields, type Plant } from '@sproutscout/shared';
import type { CsvRow } from './csv.js';
import { isGap } from './enrich.js';

export function measurement(text: string, scale = 1, offset = 0) {
  const match = /^(\d+(?:\/\d+|\.\d+)?)(?:[-–](\d+(?:\/\d+|\.\d+)?))?$/u.exec(text);
  if (!match) return;
  function convert(raw: string) {
    const [n, d = '1'] = raw.split('/');
    return Number(((Number(n) / Number(d) + offset) * scale).toFixed(3));
  }
  const min = convert(match[1]!);
  const max = convert(match[2] ?? match[1]!);
  if (Number.isFinite(max) && min <= max) return { min, max };
  return undefined;
}

// Only explicit seed instructions. Soil temperatures for transplanting and
// frost dates are not evidence for germination temperatures or hardiness.
export function primarySeeds(row: CsvRow, plant: Plant) {
  const url = row.url?.trim();
  if (!url || !/^https?:\/\//u.test(url)) return;
  const sow = (row.sowing_method ?? '')
    .replaceAll('¼', '1/4')
    .replaceAll('½', '1/2')
    .replaceAll('⅛', '1/8');
  const text = (row.description ?? '') + ' ' + sow;
  const add = (field: keyof typeof seedFields.shape, value: unknown, derived = false) => {
    if (
      !isGap(plant[field]) ||
      plant.fieldSources[field]?.length ||
      (plant.quality[field] && plant.quality[field] !== 'missing')
    )
      return;
    const parsed = seedFields.shape[field].safeParse(value);
    if (!parsed.success) return;
    Object.assign(plant, { [field]: parsed.data });
    plant.fieldSources[field] = [url];
    plant.quality[field] = derived ? 'derived' : 'source';
    if (!plant.sources.includes(url)) plant.sources.push(url);
  };
  add(
    'daysToGermination',
    measurement((row.days_to_germination ?? '').trim().replace(/ days?$/iu, '')),
  );
  const direct = /^direct(?:ly)? (?:sow|seed)\b/iu.test(sow);
  const indoors = /^start (?:seeds? )?indoors\b/iu.test(sow);
  if (
    (direct || indoors) &&
    !/\b(?:avoid|not|never|instead|don't|grafted|cuttings)\b/iu.test(sow)
  ) {
    const either = direct
      ? /\b(?:start(?:ed)? (?:seeds? )?indoors|or transplant)\b/iu.test(sow)
      : /\bdirect (?:sow|seed)\b/iu.test(sow);
    add('seedingMethod', either ? 'either' : direct ? 'direct' : 'transplant', true);
    const depth =
      /\b(?:plant|sow) (?:seeds? )?([\d./]+(?:(?:-| to )[\d./]+)?) inch(?:es)? deep\b/iu.exec(sow);
    if (depth) add('plantingDepthCm', measurement(depth[1]!.replace(' to ', '-'), 2.54), true);
  }
  const temp = /\bgerminate at (\d+(?:-\d+)?)°F\b/iu.exec(sow);
  if (temp) add('germinationTemperatureC', measurement(temp[1]!, 5 / 9, -32), true);
  for (const kind of ['heat', 'cold'] as const) {
    if (
      new RegExp('\\b' + kind + '[- ]tolerant\\b', 'i').test(text) &&
      !new RegExp(
        '\\b(?:not|less|more|most|poorly|never) (?:very )?' +
          kind +
          '[- ]tolerant|' +
          kind +
          '[- ]tolerant (?:than|for transplant)',
        'i',
      ).test(text)
    )
      add(kind === 'heat' ? 'heatTolerant' : 'coldTolerant', true);
  }
  const habit = /\b(indeterminate|determinate)\b/iu.exec(row.description ?? '');
  if (habit && !/\b(?:semi[- ]?|not )(?:in)?determinate\b/iu.test(text))
    add('growthHabit', habit[1]!.toLowerCase() === 'determinate' ? 'Determinate' : 'Indeterminate');
}
