import type { CatalogPlant } from './catalog-client.js';

type Range = { min: number; max: number };

function formatRange(range: Range, unit: string, convert: (value: number) => number) {
  const min = convert(range.min);
  const max = convert(range.max);
  return `${min === max ? min : `${min}–${max}`} ${unit}`;
}

export function formatGerminationDays(range: Range) {
  return formatRange(range, range.min === 1 && range.max === 1 ? 'day' : 'days', (value) => value);
}

export function formatPlantingDepth(range: Range) {
  return formatRange(range, 'in', (value) => Number((value / 2.54).toFixed(2)));
}

export function formatGerminationTemperature(range: Range) {
  return formatRange(range, '°F', (value) => Math.round((value * 9) / 5 + 32));
}

export const seedingMethodLabel: Record<NonNullable<CatalogPlant['seedingMethod']>, string> = {
  direct: 'Direct sow',
  transplant: 'Transplant',
  either: 'Direct sow or transplant',
};
