import { careFields, seedFields, plantCategorySchema, type Plant } from '@sproutscout/shared';

const fields = {
  ...careFields.shape,
  ...seedFields.shape,
  category: plantCategorySchema.exclude(['unknown']),
};
type Field = keyof typeof fields;
interface Fact {
  slug: string;
  varietyId: string | null;
  botanicalName: string | null;
  field: Field;
  value: unknown;
  quality: 'source' | 'derived';
  url: string;
}

export function isGap(value: unknown): boolean {
  return (
    value == null ||
    (typeof value === 'string' && ['', 'unknown'].includes(value.trim().toLowerCase()))
  );
}

// Apply only reviewed facts, after all primary sources. Fail the build on drift
// so that a later upstream correction always wins and gets an explicit review.
export function fillGaps(plants: Plant[], varietyById: Map<string, Plant>, json: string) {
  const facts: Fact[] = JSON.parse(json);
  if (!Array.isArray(facts)) throw new Error('Expected an array of catalog facts');
  const bySlug = new Map(plants.map((plant) => [plant.slug, plant]));
  for (const { slug, varietyId, botanicalName, field, value, quality, url } of facts) {
    const plant = bySlug.get(slug);
    const key = slug + '.' + field;
    if (
      !plant ||
      plant.botanicalName !== botanicalName ||
      (plant.kind === 'variety' ? varietyById.get(varietyId ?? '') !== plant : varietyId !== null)
    )
      throw new Error('Catalog identity mismatch: ' + key);
    if (
      !Object.hasOwn(fields, field) ||
      !isGap(plant[field]) ||
      plant.fieldSources[field]?.length ||
      (plant.quality[field] && plant.quality[field] !== 'missing')
    )
      throw new Error('Protected or duplicate catalog field: ' + key);
    if (
      typeof url !== 'string' ||
      !URL.canParse(url) ||
      !['http:', 'https:'].includes(new URL(url).protocol) ||
      !['source', 'derived'].includes(quality) ||
      isGap(value)
    )
      throw new Error('Invalid catalog fact: ' + key);
    const parsed = fields[field].parse(value);
    Object.assign(plant, { [field]: parsed });
    plant.quality[field] = quality;
    plant.fieldSources[field] = [url];
    if (!plant.sources.includes(url)) plant.sources.push(url);
    if (
      plant.usdaZoneMin &&
      plant.usdaZoneMax &&
      Number.parseInt(plant.usdaZoneMin) > Number.parseInt(plant.usdaZoneMax)
    )
      throw new Error('Inverted hardiness range: ' + key);
  }
}
