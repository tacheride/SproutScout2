import 'fake-indexeddb/auto';
import { newId, db, applyEdits } from '@sproutscout/local-db';
import { blockLayout, reservations, reserved } from './blockGeometry.js';
import { previewBlock, blockBatch, assignedBlocks } from './blockBatch.js';
import { scheduleBatch } from './scheduleBatch.js';
import { expect, test } from 'vitest';
import { monthDaySchema, type Area, type Garden } from '@sproutscout/shared';
import type { CatalogPlant } from '../catalog-client.js';
import { sequence, templates } from './blockPlans.js';
import { shiftDay } from './dates.js';
import { growingSteps } from './growing.js';
import { plantingDates } from './growingTasks.js';

const springDirect = { directSow: { start: 'March', end: 'May' } };
function variety(
  slug: string,
  commonName: string,
  spacingCm: number,
  daysToMaturity: number,
  extra: Partial<CatalogPlant> = {},
): CatalogPlant {
  return {
    slug,
    commonName,
    spacingCm,
    daysToMaturity,
    kind: 'variety',
    parentId: null,
    botanicalName: null,
    family: null,
    category: 'vegetable',
    lifeCycle: 'annual',
    sun: 'unknown',
    usdaZoneMin: null,
    usdaZoneMax: null,
    zoneCalendars: { 7: springDirect },
    ...extra,
  };
}

// Inputs from the catalog snapshot. Unit tests run before catalog assets are built.
const varieties = [
  variety('cilantro', 'Cilantro', 12.7, 20.5, {}),
  variety('spicy-globe-basil', 'Spicy Globe Basil', 17.78, 65, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 6,
  }),
  variety('arugula-rocket', "Arugula 'Rocket'", 12.7, 30, { sowDirectDaysRelativeLastFrost: -21 }),
  variety('fernleaf-dill', 'Fernleaf Dill', 22.86, 45, {}),
  variety('boston-pickling', 'Boston Pickling', 25.4, 52.5, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 3.5,
    transplantDaysAfterLastFrost: 14,
  }),
  variety('purple-beauty-bell-pepper', 'Purple Beauty Bell Pepper', 38.1, 72.5, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 8,
    transplantDaysAfterLastFrost: 21,
  }),
  variety('hakurei-turnip', 'Hakurei Turnip', 8.89, 38, {}),
  variety('royal-burgundy-bush-bean', 'Royal Burgundy Bush Bean', 12.7, 53, {}),
  variety('japanese-purple-pickling', 'Japanese Purple Pickling', 53.34, 70, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 8,
  }),
  variety('bok-choy-joi-choi', "Bok Choy 'Joi Choi'", 17.78, 47.5, {}),
  variety('zucchini-partenon', 'Zucchini Partenon', 76.2, 50, {}),
  variety('genovese-basil', 'Genovese Basil', 38.1, 68, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 6,
  }),
  variety('carmine-splendor', 'Carmine Splendor', 53.34, 51, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 3.5,
    sowDirectDaysRelativeLastFrost: 17.5,
  }),

  variety('french-breakfast-radish', 'French Breakfast Radish', 3.81, 21),
  variety('cherokee-purple', 'Cherokee Purple', 76.2, 72, {
    botanicalName: 'Solanum lycopersicum',
    sun: 'full',
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 7,
    transplantDaysAfterLastFrost: 14,
    zoneCalendars: {
      7: {
        indoorSow: { start: 'February', end: 'March' },
        transplant: { start: 'April', end: 'May' },
      },
    },
  }),
  variety('loose-leaf-green-grand-rapids', 'Loose Leaf Green Grand Rapids', 17.78, 50, {
    sowIndoorWeeksBeforeFrost: 5,
  }),
  variety('maxibel', 'Maxibel', 12.7, 50, {
    zoneCalendars: { 7: { directSow: { start: 'April', end: 'June' } } },
  }),
  variety('spinach', 'Spinach', 11.43, 25, { frostTolerant: true }),
  variety('sugar-snap', 'Sugar Snap', 7.62, 58),
  variety('little-leaf-cucumber', 'Little Leaf Cucumber', 22.86, 49, {
    frostTolerant: false,
    sowIndoorWeeksBeforeFrost: 2.5,
    transplantDaysAfterLastFrost: 14,
    zoneCalendars: { 7: { transplant: { start: 'May', end: 'June' } } },
  }),
  variety('red-russian-kale', 'Red Russian Kale', 38.1, 57.5, {
    frostTolerant: true,
    zoneCalendars: {
      7: {
        ...springDirect,
        indoorSow: { start: 'February', end: 'March' },
        transplant: { start: 'April', end: 'May' },
      },
    },
  }),
  variety('paris-market-carrot', 'Paris Market Carrot', 6.35, 55),
  variety('chioggia-beet', 'Chioggia Beet', 8.89, 55),
  variety(
    'yellow-summer-squash-early-prolific-straightneck',
    'Yellow Summer Squash (Early Prolific Straightneck)',
    106.68,
    52.5,
    {
      sowIndoorWeeksBeforeFrost: 2.5,
      zoneCalendars: { 7: { directSow: { start: 'April', end: 'June' } } },
    },
  ),
];
const plants = new Map(varieties.map((plant) => [plant.slug, plant]));
const garden = { hardinessZone: '7a', lastSpringFrost: '04-15', firstFallFrost: '10-12' } as Garden;
const area = { sun: 'full' } as Area;
const tomato = templates[0]!;

test.each(templates)('$name runs through three non-overlapping seasonal crops', (template) => {
  const result = sequence(template, 2026, 0, garden, area, plants);
  expect(result.errors).toEqual([]);
  expect(result.warnings.join(' ')).toContain('Estimated dates');
  expect(result.rounds).toHaveLength(3);
  for (const [index, round] of result.rounds.entries()) {
    const { plant, plan, harvest, end } = round;
    expect(plant.kind).toBe('variety');
    expect(plant.spacingCm).toBeGreaterThan(0);
    expect(plantingDates(plan, plant, garden)).toMatchObject({
      harvestStart: harvest,
      harvestEnd: end,
    });
    expect(end).toBe(shiftDay(harvest, 13));
    expect(end < '2026-10-12').toBe(true);
    if (index) expect(plan.start > result.rounds[index - 1]!.end).toBe(true);
  }
});

test('indoor stages can overlap and date shifts move outdoor and indoor dates by a week', () => {
  const base = sequence(tomato, 2026, 0, garden, area, plants);
  const shifted = sequence(tomato, 2026, 7, garden, area, plants);
  expect(shifted.rounds).toHaveLength(3);
  const seedDate = (index: number, result: typeof base) => {
    const { plant, plan } = result.rounds[index]!;
    return growingSteps(plan, plant, garden).steps.find((step) => step.key === 'seed_start')!.date;
  };
  expect(seedDate(2, base) < base.rounds[1]!.end).toBe(true);
  expect(seedDate(2, shifted)).toBe(shiftDay(seedDate(2, base), 7));
  for (const [index, { plan, end }] of shifted.rounds.entries()) {
    expect(plan.start).toBe(shiftDay(base.rounds[index]!.plan.start, 7));
    expect(end).toBe(shiftDay(base.rounds[index]!.end, 7));
  }
  expect(shifted.errors).toEqual([]);
  expect(sequence(tomato, 2026, 14, garden, area, plants).errors).toContainEqual(
    expect.stringMatching(/first fall frost/),
  );
  expect(sequence(tomato, 2026, 1, garden, area, plants).errors).toContainEqual(
    expect.stringMatching(/whole weeks/),
  );
});

test('uses garden frost dates, flags sun conflicts and prompts for missing frost dates', () => {
  const later = {
    ...garden,
    lastSpringFrost: monthDaySchema.parse('04-22'),
    firstFallFrost: monthDaySchema.parse('10-19'),
  };
  const result = sequence(tomato, 2026, 0, later, area, plants);
  expect(result.rounds[1]!.plan.start).toBe('2026-05-15');
  expect(result.rounds[2]!.end).toBe('2026-10-11');
  expect(sequence(tomato, 2026, 0, garden, { ...area, sun: 'shade' }, plants).errors).toContain(
    'Cherokee Purple needs full sun.',
  );
  expect(
    sequence(tomato, 2026, 0, { ...garden, firstFallFrost: null }, area, plants),
  ).toMatchObject({
    rounds: [],
    errors: ['Set both frost dates in your garden profile.'],
  });
});

test('recommends seed depth, method and support without moving the crop rounds', () => {
  const slug = 'cherokee-purple';
  const resolved = new Map(plants).set(slug, {
    ...plants.get(slug)!,
    plantingDepthCm: { min: 0.635, max: 1.27 },
    seedingMethod: 'direct',
    heatTolerant: true,
    growthHabit: 'Indeterminate',
  });
  const baseline = sequence(tomato, 2026, 0, garden, area, plants);
  const result = sequence(tomato, 2026, 0, garden, area, resolved);
  const recommendation = result.warnings.find((warning) => warning.includes('Seed depth'));
  expect(recommendation).toContain('Catalog method · Direct sow. Block method · Start indoors.');
  expect(recommendation).toContain('Seed depth · 0.25–0.5 in.');
  expect(recommendation).toContain('Install a sturdy stake or cage at transplant.');
  expect(recommendation).toContain('Heat tolerant for the summer round.');
  expect(result.errors).toEqual(baseline.errors);
  expect(result.rounds.map(({ plan, harvest, end }) => ({ plan, harvest, end }))).toEqual(
    baseline.rounds.map(({ plan, harvest, end }) => ({ plan, harvest, end })),
  );
});

test('keeps catalog overrides and reports unavailable spacing, maturity or varieties', () => {
  const slug = 'cherokee-purple';
  const plant = plants.get(slug)!;
  const resolved = new Map(plants).set(slug, { ...plant, spacingCm: null, daysToMaturity: 80 });
  const result = sequence(tomato, 2026, 0, garden, area, resolved);
  expect(result.errors).toContain('Cherokee Purple needs spacing to fit this block.');
  expect(result.rounds[1]!.harvest).toBe(shiftDay(result.rounds[1]!.plan.start, 80));
  resolved.set(slug, { ...plant, daysToMaturity: null });
  expect(sequence(tomato, 2026, 0, garden, area, resolved)).toMatchObject({
    rounds: [expect.anything()],
    errors: ['Cherokee Purple needs days to maturity to estimate harvest.'],
  });
  resolved.delete(slug);
  expect(sequence(tomato, 2026, 0, garden, area, resolved).errors).toEqual([
    'The catalog variety for tomatoes is unavailable.',
  ]);
});

function bedFixture() {
  const profile = { ...garden, id: newId(), timezone: 'America/Chicago' };
  const bed: Area = {
    id: newId(),
    gardenId: profile.id,
    kind: 'bed',
    shape: 'rect',
    widthCm: 121.92,
    heightCm: 243.84,
    diameterCm: null,
    pointsCm: null,
    bedType: 'raised',
    name: 'Sunny',
    sun: 'full',
    xCm: 0,
    yCm: 0,
    rotationDeg: 0,
    notes: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  };
  return { area: bed, garden: profile, plants, year: 2026, rows: [] };
}
test('suggests 3+3+2 down a tall bed, sizes plans to width and supports a single container', () => {
  const fixture = bedFixture();
  const layout = blockLayout(fixture.area);
  expect(layout.horizontal).toBe(false);
  expect(layout.widths.map((v) => Math.round(v / 30.48))).toEqual([3, 3, 2]);
  expect(previewBlock(fixture, 0, tomato, 0).errors).toEqual([]);
  expect(previewBlock(fixture, 2, tomato, 0).errors.join(' ')).toMatch(/wider/);
  const pot: Area = {
    ...fixture.area,
    kind: 'pot',
    shape: 'circle',
    diameterCm: 45.72,
    widthCm: null,
    heightCm: null,
  };
  expect(blockLayout(pot).widths).toEqual([45.72]);
  const preview = previewBlock({ ...fixture, area: pot }, 0, templates[1]!, 0);
  expect(preview.errors).toEqual([]);
  expect(preview.rounds.every((r) => r.quantity > 0)).toBe(true);
});
test('applies atomically, rejects stale writes and reserves the entire block including crop gaps', async () => {
  const base = bedFixture();
  await db.open();
  try {
    await db.areas.put(base.area);
    const preview = previewBlock(base, 0, tomato, 0);
    const apply = () => applyEdits(() => blockBatch(base, { index: 0, preview }));
    expect(await db.tasks.count()).toBe(0);
    await apply();
    await expect(apply()).rejects.toThrow(/changed/);
    const current = {
      ...base,
      area: (await db.areas.get(base.area.id))!,
      rows: await db.plantings.toArray(),
    };
    expect(current.rows).toHaveLength(3);
    const booked = reservations(current.area, current.rows);
    const day = { start: '2026-05-01', end: '2026-05-01' };
    expect(reserved(current.area, booked, { x: 90, y: 10 }, 1, day)?.index).toBe(0);
    expect(reserved(current.area, booked, { x: 90, y: 130 }, 1, day)).toBeUndefined();
    expect(
      assignedBlocks(current, await db.tasks.toArray())[0]?.rounds.map((r) => r.quantity),
    ).toEqual(preview.rounds.map((r) => r.quantity));
    await expect(blockBatch(current, { widths: [243.84] })).rejects.toThrow(/Clear/);
    await expect(
      scheduleBatch(current.garden, plants, [
        { table: 'plantings', id: current.rows[0]!.id, patch: { xCm: 20 } },
      ]),
    ).rejects.toThrow(/Garden Blocks/);
    const manual = { ...current.rows[0]!, id: newId() };
    expect(
      previewBlock({ ...current, rows: [...current.rows, manual] }, 0, tomato, 0).errors.join(' '),
    ).toContain('already occupies');
    const replacement = previewBlock(current, 0, templates[1]!, 0);
    await applyEdits(() => blockBatch(current, { index: 0, preview: replacement }));
    const live = (await db.plantings.toArray()).filter((r) => !r.deletedAt);
    expect(live).toHaveLength(3);
    expect(live.some((r) => r.plantId === 'cherokee-purple')).toBe(false);
  } finally {
    await db.delete();
  }
});
