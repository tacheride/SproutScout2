import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { isGap } from '../dist/src/enrich.js';

const root = new URL('../../../', import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const { plants, version } = await readJson('apps/web/public/catalog/catalog.json');
const facts = await readJson('packages/catalog/data/reviewed-facts.json');
const out = new URL('docs/plant-gaps/current/', root);
const fields = [...new Set(plants.flatMap(Object.keys))].filter(
  (k) => !['parentId', 'quality', 'fieldSources'].includes(k),
);
const missing = (v) => isGap(v) || (typeof v === 'object' && !Object.keys(v).length);
const inventory = plants
  .map((p) => ({
    slug: p.slug,
    kind: p.kind,
    commonName: p.commonName,
    botanicalName: p.botanicalName,
    parentId: p.parentId,
    missingFields: fields.filter((k) => missing(p[k])),
    ...(p.kind === 'variety' && !p.parentId ? { parentLinkAbsent: true } : {}),
  }))
  .sort((a, b) => a.slug.localeCompare(b.slug, 'en'));
const bySlug = new Map(plants.map((p) => [p.slug, p]));
for (const fact of facts) {
  const p = bySlug.get(fact.slug);
  if (
    p?.[fact.field] !== fact.value ||
    p.quality[fact.field] !== fact.quality ||
    !p.fieldSources[fact.field]?.includes(fact.url)
  )
    throw new Error('Build the current catalog before regenerating the gap report.');
}
const counts = fields
  .map((field) => {
    const gaps = inventory.filter((p) => p.missingFields.includes(field));
    const varieties = gaps.filter((p) => p.kind === 'variety').length;
    const added = facts.filter((f) => f.field === field).length;
    return { field, added, varieties, species: gaps.length - varieties, total: gaps.length };
  })
  .sort((a, b) => b.added - a.added || b.total - a.total);
const total = counts.reduce((n, c) => n + c.total, 0);
const summary = [
  '# Plant catalog gaps',
  '',
  `Catalog ${version} contains ${plants.length} plants. The reviewed supplement fills ${facts.length} fields across ${new Set(facts.map((f) => f.slug)).size} plants. ${total} gaps remain.`,
  '',
  'The companion plants.jsonl lists every plant by slug. Report a proposed value, matching slug, field, source URL and supporting evidence. Leave uncertain or inapplicable methods empty. Species can be intentionally sparse. A missing parent is flagged separately. Empty source lists and zone calendars each count as one gap. Personal overrides are excluded.',
  '',
  'Distances use centimeters. Indoor sowing uses weeks before the last spring frost. Direct sowing and transplanting use signed day offsets from that frost date.',
  '',
  '| Field | Filled | Missing in varieties | Missing in species | Total missing |',
  '| --- | ---: | ---: | ---: | ---: |',
  ...counts.map((c) => `| ${c.field} | ${c.added} | ${c.varieties} | ${c.species} | ${c.total} |`),
  '',
];
await mkdir(out, { recursive: true });
await writeFile(
  new URL('plants.jsonl', out),
  inventory.map((row) => JSON.stringify(row)).join('\n') + '\n',
);
await writeFile(new URL('plant-gaps.md', out), summary.join('\n'));
console.log(summary[2]);
