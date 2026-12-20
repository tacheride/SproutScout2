import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  areaSchema,
  gardenBlocksSchema,
  gardenSchema,
  householdSchema,
  isoDateSchema,
  journalEntrySchema,
  monthDaySchema,
  opSchema,
  photoSchema,
  serverSyncedTableSchemas,
  plantOverrideSchema,
  plantRelationSchema,
  plantingSchema,
  plantSchema,
  taskSchema,
  ulidSchema,
  userSchema,
} from './index.js';

const id = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const timestamps = {
  id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
};

describe('garden blocks', () => {
  const assignment = {
    planId: 'spring-to-fall',
    shift: -7,
    plantingIds: [id, '01ARZ3NDEKTSV4RRFFQ69G5FAW', '01ARZ3NDEKTSV4RRFFQ69G5FAX'],
  };
  const blocks = { widths: [0.5, 1], seasons: { '2027': [assignment, null] } };

  it('preserves omitted, empty, and populated block settings in synced area rows', () => {
    const fixture = rowFixtures.find(([table]) => table === 'areas')![2];
    expect(areaSchema.parse(fixture).blocks).toBeUndefined();
    expect(areaSchema.parse({ ...fixture, blocks: null }).blocks).toBeNull();
    expect(areaSchema.parse({ ...fixture, blocks }).blocks).toEqual(blocks);
    expect(serverSyncedTableSchemas.areas.parse({ ...fixture, blocks, clocks: {} }).blocks).toEqual(
      blocks,
    );
  });

  it('requires positive weights, matching yearly slots, and unique planting IDs', () => {
    for (const invalid of [
      { ...blocks, widths: [] },
      { ...blocks, widths: [1, 2, 3, 4, 5] },
      { ...blocks, widths: [0, 1] },
      { ...blocks, seasons: { spring: [assignment, null] } },
      { ...blocks, seasons: { '2027': [assignment] } },
      { ...blocks, seasons: { '2027': [assignment, assignment] } },
      { ...blocks, seasons: { ...blocks.seasons, '2028': [assignment, null] } },
      { ...blocks, seasons: { '2027': [{ ...assignment, shift: 1.5 }, null] } },
      { ...blocks, seasons: { '2027': [{ ...assignment, plantingIds: [id] }, null] } },
      {
        ...blocks,
        seasons: { '2027': [{ ...assignment, plantingIds: [id, 'tomato', id] }, null] },
      },
    ]) {
      expect(gardenBlocksSchema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false);
    }
  });
});

const rowFixtures = [
  ['households', householdSchema, { ...timestamps, name: 'Home', inviteCode: 'ABCD2345' }],
  [
    'users',
    userSchema,
    {
      ...timestamps,
      householdId: id,
      email: 'gardener@example.test',
      displayName: 'Gardener',
      passwordHash: 'scrypt-hash',
      role: 'owner',
      calendarToken: 'calendar-token',
    },
  ],
  [
    'gardens',
    gardenSchema,
    {
      ...timestamps,
      householdId: id,
      name: 'Backyard',
      latitude: null,
      longitude: null,
      timezone: 'America/Chicago',
      hardinessZone: null,
      lastSpringFrost: '04-15',
      firstFallFrost: '10-15',
      frostAlertThresholdC: 1,
    },
  ],
  [
    'areas',
    areaSchema,
    {
      ...timestamps,
      gardenId: id,
      kind: 'bed',
      name: 'North bed',
      shape: 'rect',
      widthCm: 120,
      heightCm: 240,
      diameterCm: null,
      pointsCm: null,
      xCm: 0,
      yCm: 0,
      rotationDeg: 0,
      sun: 'unknown',
      notes: null,
    },
  ],
  [
    'plants',
    plantSchema,
    {
      slug: 'tomato',
      kind: 'species',
      parentId: null,
      commonName: 'Tomato',
      botanicalName: null,
      family: null,
      category: 'warm_season',
      lifeCycle: 'annual',
      plantHeightCm: null,
      spacingCm: null,
      rowSpacingCm: null,
      containerFriendly: null,
      daysToMaturity: null,
      sun: 'unknown',
      sunNotes: null,
      waterNeeds: null,
      waterNotes: null,
      soilType: null,
      soilPh: null,
      frostTolerant: null,
      sowIndoorWeeksBeforeFrost: null,
      sowDirectDaysRelativeLastFrost: null,
      transplantDaysAfterLastFrost: null,
      usdaZoneMin: null,
      usdaZoneMax: null,
      zoneCalendars: {},
      sources: [],
      fieldSources: {},
      license: 'CC BY 4.0',
      quality: { spacingCm: 'missing' },
    },
  ],
  [
    'plant_relations',
    plantRelationSchema,
    {
      plantId: 'tomato',
      otherPlantId: null,
      otherTerm: 'basil',
      relation: 'companion',
      reason: null,
      source: 'catalog-source',
    },
  ],
  [
    'plant_overrides',
    plantOverrideSchema,
    { ...timestamps, householdId: id, plantId: 'tomato', field: 'spacingCm', value: 45 },
  ],
  [
    'plantings',
    plantingSchema,
    {
      ...timestamps,
      areaId: id,
      plantId: 'tomato',
      label: null,
      method: 'transplant',
      xCm: 30,
      yCm: 45,
      regionPointsCm: null,
      regionPattern: null,
      quantity: 1,
      spacingCmOverride: null,
      sowIndoorDate: null,
      sowDate: null,
      transplantDate: '2026-05-15',
      harvestStart: null,
      harvestEnd: null,
      removeDate: null,
      status: 'planned',
      successionGroupId: null,
      notes: null,
    },
  ],
  [
    'tasks',
    taskSchema,
    {
      ...timestamps,
      gardenId: id,
      plantingId: null,
      areaId: id,
      type: 'water',
      title: 'Water the bed',
      notes: null,
      dueDate: '2026-06-01',
      completedAt: null,
      completedByUserId: null,
      snoozedUntil: null,
      source: 'manual',
      ruleKey: null,
      userEdited: false,
      recurrence: null,
      assigneeUserId: null,
    },
  ],
  [
    'journal_entries',
    journalEntrySchema,
    {
      ...timestamps,
      gardenId: id,
      areaId: null,
      plantingId: null,
      date: '2026-06-01',
      text: 'First garden note',
      harvestWeightG: null,
      photoIds: [],
    },
  ],
  [
    'photos',
    photoSchema,
    { ...timestamps, householdId: id, width: 400, height: 300, bytes: 2048, path: null },
  ],
] as const;

describe('branded identifiers and dates', () => {
  it('accepts valid ULIDs and rejects invalid ones', () => {
    expect(ulidSchema.safeParse(id).success).toBe(true);
    expect(ulidSchema.safeParse('not-a-ulid').success).toBe(false);
  });

  it('accepts valid ISO dates and rejects impossible dates', () => {
    expect(isoDateSchema.safeParse('2024-02-29').success).toBe(true);
    expect(isoDateSchema.safeParse('2026-02-29').success).toBe(false);
  });

  it('accepts valid month-day values and rejects invalid month days', () => {
    expect(monthDaySchema.safeParse('02-29').success).toBe(true);
    expect(monthDaySchema.safeParse('02-30').success).toBe(false);
  });
});

describe.each(rowFixtures)('%s schema', (_name, schema, fixture) => {
  const schemaToTest = schema as z.ZodType;

  it('accepts a valid row', () => {
    expect(schemaToTest.safeParse(fixture).success).toBe(true);
  });

  it('rejects rows missing required fields and invalid row ids where present', () => {
    expect(schemaToTest.safeParse({}).success).toBe(false);
    if (typeof fixture === 'object' && fixture !== null && 'id' in fixture) {
      expect(schemaToTest.safeParse({ ...fixture, id: 'invalid' }).success).toBe(false);
    }
  });
});

describe('cross-field validation', () => {
  it('requires a relation target to be either an exact plant or a term', () => {
    expect(
      plantRelationSchema.safeParse({
        plantId: 'tomato',
        otherPlantId: null,
        otherTerm: null,
        relation: 'companion',
        reason: null,
        source: 'catalog-source',
      }).success,
    ).toBe(false);
  });

  it('requires planting location data to use one supported representation', () => {
    const fixture = rowFixtures.find(([name]) => name === 'plantings')?.[2];
    expect(fixture).toBeDefined();
    if (fixture === undefined) return;
    expect(plantingSchema.safeParse({ ...fixture, xCm: null, yCm: null }).success).toBe(false);
  });

  it('preserves optional growing settings in client and server planting rows', () => {
    const fixture = rowFixtures.find(([name]) => name === 'plantings')![2];
    const growing = {
      mode: 'seed',
      dates: { seed_start: '2026-03-01', plant: '2026-05-15' },
      skipped: ['harden_off', 'custom0'],
      extra: [{ title: 'Check ties', date: '2026-06-01' }],
      seedLead: 75,
    };
    expect(plantingSchema.parse(fixture).growing).toBeUndefined();
    expect(plantingSchema.parse({ ...fixture, growing: null }).growing).toBeNull();
    expect(plantingSchema.parse({ ...fixture, growing }).growing).toEqual(growing);
    expect(
      serverSyncedTableSchemas.plantings.parse({ ...fixture, growing, clocks: {} }).growing,
    ).toEqual(growing);

    for (const patch of [
      { mode: 'unknown' },
      { dates: { plant: '2026-02-29' } },
      { dates: { unsupported: '2026-04-15' } },
      { skipped: ['unsupported'] },
      { extra: [{ title: 'Check ties', date: 'June 1' }] },
      { seedLead: -1 },
    ]) {
      expect(
        plantingSchema.safeParse({ ...fixture, growing: { ...growing, ...patch } }).success,
      ).toBe(false);
    }
  });

  it('validates sync operation shape and table name', () => {
    const op = {
      id,
      deviceId: 'device-1',
      hlc: '0000000000001:000000:device-1',
      table: 'plantings',
      rowId: id,
      kind: 'patch',
      patch: { notes: 'Updated' },
    };
    expect(opSchema.safeParse(op).success).toBe(true);
    expect(opSchema.safeParse({ ...op, table: 'plants' }).success).toBe(false);
  });

  it('adds per-field clocks to every server-side synced row schema', () => {
    const base = rowFixtures.find(([name]) => name === 'households')?.[2];
    expect(base).toBeDefined();
    if (base === undefined) return;
    expect(
      serverSyncedTableSchemas.households.safeParse({
        ...base,
        clocks: { name: '0000000000001:000000:device-1' },
      }).success,
    ).toBe(true);
    expect(serverSyncedTableSchemas.households.safeParse(base).success).toBe(false);
  });
});
