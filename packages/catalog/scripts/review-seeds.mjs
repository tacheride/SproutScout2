import { isGap } from '../dist/src/enrich.js';
import { measurement } from '../dist/src/seeds.js';

const normalize = (value = '') =>
  value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/gu, '')
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();
function names(product) {
  const title = normalize(product.title);
  const crop = normalize(product.product_type.replace(/ Seeds$/u, ''));
  const names = [title];
  for (const end of [crop, crop + 's']) {
    if (title.endsWith(' ' + end)) names.push(title.slice(0, -end.length - 1));
    if (title.startsWith(end + ' ')) names.push(title.slice(end.length + 1));
  }
  return names;
}

function distance(raw) {
  const match = /^(\d+(?:-\d+)?) (inches|feet)$/u.exec(raw);
  if (!match) return;
  const range = measurement(match[1], match[2] === 'feet' ? 30.48 : 2.54);
  if (range) return Number(((range.min + range.max) / 2).toFixed(2));
}
const yes = (value) => (value === 'Yes' ? true : undefined);
const mappings = {
  row_spacing: ['rowSpacingCm', distance],
  plant_height: ['plantHeightCm', distance],
  plant_spacing: ['spacingCm', distance],
  container_friendly: ['containerFriendly', yes],
  days_to_germinate: ['daysToGermination', (raw) => measurement(raw.replace(/ days$/u, ''))],
  germination_temperature: [
    'germinationTemperatureC',
    (raw) => (raw.endsWith('°F') ? measurement(raw.slice(0, -2), 5 / 9, -32) : undefined),
  ],
  planting_depth: [
    'plantingDepthCm',
    (raw) => (raw.endsWith(' inch') ? measurement(raw.slice(0, -5), 2.54) : undefined),
  ],
  seeding_method: [
    'seedingMethod',
    (raw) =>
      ({ 'Direct Sow': 'direct', Transplant: 'transplant', 'Direct Sow or Transplant': 'either' })[
        raw
      ],
  ],
  habit: [
    'growthHabit',
    (raw) =>
      ['Bush', 'Pole', 'Vining', 'Indeterminate', 'Determinate'].includes(raw) ? raw : undefined,
  ],
  heat_tolerant: ['heatTolerant', yes],
  cold_tolerant: ['coldTolerant', yes],
  light: ['sun', () => undefined],
  days_to_maturity: ['daysToMaturity', () => undefined],
  life_cycle: ['lifeCycle', () => undefined],
};

export function reviewSeeds(input, plants, rawRows) {
  const groups = new Map(),
    products = [],
    decisions = [],
    facts = [];
  const varieties = plants.filter((a) => a.kind === 'variety');
  for (const product of input.seeds) {
    const botanical = normalize(product.seed_specifications?.scientific_name ?? '');
    const titles = names(product);
    const excluded = /microgreen|sprouting|seed bundles/iu.test(product.product_type);
    const candidates =
      !botanical || excluded
        ? []
        : varieties.filter(
            (a) =>
              normalize(a.botanicalName?.split("'")[0]) === botanical &&
              titles.includes(normalize(a.commonName)),
          );
    const status = excluded
      ? 'excluded'
      : !botanical
        ? 'missing taxon'
        : !candidates.length
          ? 'unmatched'
          : candidates.length > 1
            ? 'ambiguous'
            : 'matched';
    products.push({ url: product.url, status, candidates: candidates.map((a) => a.slug) });
    if (status !== 'matched') continue;
    const plant = candidates[0];
    if (!groups.has(plant)) groups.set(plant, []);
    groups.get(plant).push(product);
  }
  for (const [plant, records] of groups) {
    const { slug, botanicalName } = plant;
    const identities = rawRows.filter(
      (r) => r.slug === slug && r.name === plant.commonName && r.scientific_name === botanicalName,
    );
    for (const [key, [field, parse]] of Object.entries(mappings)) {
      const supplied = records.filter((r) => r.seed_specifications[key]);
      if (!supplied.length) continue;
      const values = [...new Set(supplied.map((r) => r.seed_specifications[key]))];
      const urls = supplied.map((r) => r.url);
      const value = parse(values[0]);
      const decision = { slug, field, values, urls };
      let status = 'added';
      if (identities.length !== 1) status = 'identity mismatch';
      else if (
        !isGap(plant[field]) ||
        plant.fieldSources[field]?.length ||
        (plant.quality[field] && plant.quality[field] !== 'missing')
      )
        status = 'protected';
      else if (values.length !== 1) status = 'vendor conflict';
      else if (field === 'sun' && plant.sunNotes) status = 'broader existing notes';
      else if (value === undefined) status = 'unsupported or stage dependent';
      else if (!urls.every((url) => /^https:\/\/seedtime\.us\/products\/[a-z0-9-]+$/u.test(url)))
        status = 'unexpected product URL';
      else
        facts.push({
          slug,
          botanicalName,
          varietyId: identities[0].id,
          field,
          value,
          url: urls[0],
          quality: /Cm$|TemperatureC$/u.test(field) ? 'derived' : 'source',
        });
      decisions.push({ ...decision, status });
    }
  }
  return { products, decisions, facts };
}
