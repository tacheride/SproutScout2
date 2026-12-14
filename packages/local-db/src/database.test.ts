import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { gardenSchema } from '@sproutscout/shared';
import { db, SproutScoutDatabase } from './database.js';
import { advanceHlc, tickHlc } from './clock.js';
import { mutate, observeHlc, savePlantOverride, removePlantOverride } from './mutate.js';

const gardenId = '01JGFJJZ000000000000000000';
const householdId = '01JGFJJZ000000000000000001';
const timestamp = '2026-01-01T12:00:00.000Z';
const garden = gardenSchema.parse({
  id: gardenId,
  householdId,
  name: 'Kitchen garden',
  latitude: null,
  longitude: null,
  timezone: 'America/Chicago',
  hardinessZone: null,
  lastSpringFrost: null,
  firstFallFrost: null,
  frostAlertThresholdC: 2,
  createdAt: timestamp,
  updatedAt: timestamp,
  deletedAt: null,
});

beforeEach(async () => {
  await db.open();
});

afterEach(async () => {
  db.close();
  await db.delete();
});

describe('local database mutations', () => {
  it('writes the row and its outbox operation atomically', async () => {
    const result = await mutate('gardens', gardenId, garden);

    expect(result.name).toBe('Kitchen garden');
    expect(await db.gardens.get(gardenId)).toEqual(result);
    const [op] = await db.outbox.toArray();
    expect(op).toMatchObject({ table: 'gardens', rowId: gardenId, kind: 'put' });

    await expect(mutate('gardens', gardenId, { name: '' })).rejects.toThrow();
    expect(await db.gardens.get(gardenId)).toEqual(result);
    expect(await db.outbox.count()).toBe(1);
  });

  it('persists rows when the database is reopened', async () => {
    await mutate('gardens', gardenId, garden);
    db.close();

    const reopened = new SproutScoutDatabase('sproutscout');
    await expect(reopened.gardens.get(gardenId)).resolves.toMatchObject({ name: 'Kitchen garden' });
    reopened.close();
  });

  it('advances and persists the local clock when a remote clock is observed', async () => {
    const received = tickHlc(null, Date.now() + 1_000, 'remote-device');
    const advanced = await observeHlc(received);

    expect(advanced > received).toBe(true);
    await expect(db.device_state.get('hlc')).resolves.toEqual({ key: 'hlc', value: advanced });
  });
});

describe('hybrid logical clock', () => {
  it('is strictly increasing under changing and rolling-back wall clocks', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 9_999_999_999_999 }), { minLength: 1 }),
        (times) => {
          let previous: string | null = null;
          for (const time of times) {
            const next = tickHlc(previous, time, 'device');
            if (previous !== null) expect(next > previous).toBe(true);
            previous = next;
          }
        },
      ),
      { numRuns: 500 },
    );
  });

  it('advances past a received clock', () => {
    const local = tickHlc(null, 100, 'local');
    const remote = tickHlc(null, 200, 'remote');
    const advanced = advanceHlc(local, remote, 150, 'local');
    expect(advanced > remote).toBe(true);
  });
});

it('rejects invalid care values before enqueueing and updates one override in place', async () => {
  for (const [field, value] of [
    ['spacingCm', -1],
    ['daysToMaturity', 0],
    ['sun', 'bright'],
    ['frostTolerant', 'false'],
    ['family', ' '],
    ['slug', 'changed'],
    ['usdaZoneMin', '14'],
    ['spacingCm', NaN],
  ] as const) {
    await expect(savePlantOverride('bean', field, value)).rejects.toThrow();
  }
  expect(await db.outbox.count()).toBe(0);
  const first = await savePlantOverride('bean', 'spacingCm', 10);
  const next = await savePlantOverride('bean', 'spacingCm', 12);
  expect(next.id).toBe(first.id);
  expect(next.value).toBe(12);
  await removePlantOverride(first.id);
  expect((await db.plant_overrides.get(first.id))?.deletedAt).toBeTruthy();
  expect(await db.outbox.count()).toBe(3);
});

it('serializes simultaneous first saves for a single household field', async () => {
  const [first, second] = await Promise.all([
    savePlantOverride('pea', 'spacingCm', 10),
    savePlantOverride('pea', 'spacingCm', 20),
  ]);
  expect(first.householdId).toBe(second.householdId);
  expect(first.id).toBe(second.id);
  expect(await db.plant_overrides.count()).toBe(1);
});
