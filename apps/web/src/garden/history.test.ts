import 'fake-indexeddb/auto';
import { test, expect, afterEach } from 'vitest';
import { db, mutate, newId, type Edit } from '@sproutscout/local-db';
import { isoDateSchema, type Planting } from '@sproutscout/shared';
import { change, skipBlocked, travel, useHistory } from './history.js';
const areaId = newId();
function plant(id: string, xCm = 30, patch: Partial<Planting> = {}): Edit {
  return {
    table: 'plantings',
    id,
    patch: {
      areaId,
      plantId: 'koji',
      label: null,
      method: 'direct',
      xCm,
      yCm: 20,
      regionPointsCm: null,
      regionPattern: null,
      quantity: 1,
      spacingCmOverride: null,
      sowIndoorDate: null,
      sowDate: isoDateSchema.parse('2026-03-12'),
      transplantDate: null,
      harvestStart: null,
      harvestEnd: null,
      removeDate: null,
      status: 'planned',
      successionGroupId: null,
      notes: 'trial',
      ...patch,
    },
  };
}
afterEach(async () => {
  useHistory.setState({ past: [], future: [], error: '', notice: '', blocked: null });
  await db.delete();
});
async function snapshot() {
  return (await db.plantings.toArray())
    .filter((row) => !row.deletedAt)
    .map((row) => ({ ...row, updatedAt: null }));
}
test('undo and redo restore every visible field except sync modification time', async () => {
  await db.open();
  const id = newId(),
    copy = newId();
  await change('add', [plant(id)]);
  const actions: [string, Edit[]][] = [
    ['move', [{ table: 'plantings', id, patch: { xCm: 40, yCm: 60 } }]],
    ['copy', [plant(copy, 90)]],
    ['remove', [{ table: 'plantings', id: copy, patch: { deletedAt: new Date().toISOString() } }]],
    ['fill', [plant(newId(), 150), plant(newId(), 200)]],
    ['date', [{ table: 'plantings', id, patch: { sowDate: isoDateSchema.parse('2026-04-10') } }]],
  ];
  for (const [name, edits] of actions) {
    const before = await snapshot();
    await change(name, edits);
    const after = await snapshot();
    expect(after).not.toEqual(before);
    await travel();
    expect(await snapshot()).toEqual(before);
    await travel(true);
    expect(await snapshot()).toEqual(after);
  }
  await travel();
  await change('branch', [plant(newId())]);
  expect(useHistory.getState().future).toHaveLength(0);
});
test('a failed batch rolls back its rows, outbox and history', async () => {
  await db.open();
  await expect(
    change('invalid', [plant(newId()), plant(newId(), 100, { quantity: 0 })]),
  ).rejects.toThrow();
  expect(await db.plantings.count()).toBe(0);
  expect(await db.outbox.count()).toBe(0);
  expect(useHistory.getState().past).toHaveLength(0);
});

test('history keeps the most recent 100 commands', async () => {
  await db.open();
  const id = newId();
  await change('oldest', [plant(id)]);
  for (let x = 1; x <= 100; x++)
    await change('move ' + x, [{ table: 'plantings', id, patch: { xCm: x } }]);
  expect(useHistory.getState().past).toHaveLength(100);
  expect(useHistory.getState().past[0]?.label).toBe('move 1');
});

test('undo ignores unchanged form fields and preserves unrelated edits, redo protects later changes', async () => {
  await db.open();
  const id = newId();
  await change('add', [plant(id)]);
  await change('move', [plant(id, 55)]);
  await mutate('plantings', id, { notes: 'New note' });
  await travel();
  expect(await db.plantings.get(id)).toMatchObject({ xCm: 30, notes: 'New note' });
  await mutate('plantings', id, { xCm: 60 });
  const before = await db.outbox.count();
  await travel(true);
  expect(useHistory.getState()).toMatchObject({
    blocked: 'future',
    error: expect.stringContaining('Redo stopped'),
  });
  expect(await db.plantings.get(id)).toMatchObject({ xCm: 60, notes: 'New note' });
  expect(await db.outbox.count()).toBe(before);
  await skipBlocked();
  expect(useHistory.getState().future).toHaveLength(0);
  await travel();
  expect(useHistory.getState().blocked).toBe('past');
  expect(await db.plantings.get(id)).toMatchObject({ deletedAt: null });
});
test('a conflict leaves the entire batch, outbox and clock untouched and allows retry', async () => {
  await db.open();
  const a = newId(),
    b = newId();
  await change('fill', [plant(a), plant(b)]);
  await change('move both', [plant(a, 40), plant(b, 50)]);
  await mutate('plantings', a, { xCm: 67 });
  const before = await db.outbox.toArray(),
    clock = await db.device_state.get('hlc');
  await travel();
  expect(useHistory.getState()).toMatchObject({ blocked: 'past', notice: '', future: [] });
  expect(await db.outbox.toArray()).toEqual(before);
  expect(await db.device_state.get('hlc')).toEqual(clock);
  expect((await db.plantings.get(b))?.xCm).toBe(50);
  await mutate('plantings', a, { xCm: 40 });
  await travel();
  expect(useHistory.getState().blocked).toBeNull();
  expect((await db.plantings.toArray()).map((p) => p.xCm)).toEqual([30, 30]);
});
test('cannot undo through deletion or redo removal over a new edit', async () => {
  await db.open();
  const id = newId();
  await change('add', [plant(id)]);
  await change('move', [plant(id, 45)]);
  await mutate('plantings', id, { deletedAt: new Date().toISOString() });
  await travel();
  expect(useHistory.getState().blocked).toBe('past');
  expect((await db.plantings.get(id))?.xCm).toBe(45);
  await mutate('plantings', id, { deletedAt: null });
  await change('remove', [
    { table: 'plantings', id, patch: { deletedAt: new Date().toISOString() } },
  ]);
  await travel();
  await mutate('plantings', id, { notes: 'still needed' });
  await travel(true);
  expect(useHistory.getState().blocked).toBe('future');
  expect(await db.plantings.get(id)).toMatchObject({ deletedAt: null, notes: 'still needed' });
});
test('successive changes to one row in a single batch undo and redo in order', async () => {
  await db.open();
  const id = newId();
  await change('batch', [plant(id), plant(id, 40), plant(id, 50)]);
  await travel();
  expect(await snapshot()).toHaveLength(0);
  await travel(true);
  expect((await snapshot())[0]?.xCm).toBe(50);
});

test('undo cannot hide a harvest after a synced weight correction or remove its photos', async () => {
  await db.open();
  const id = newId(),
    photo = newId();
  const bytes = Uint8Array.of(1, 2, 3).buffer;
  await change('harvest', [
    {
      table: 'journal_entries',
      id,
      localPhotos: new Map([[photo, bytes]]),
      patch: {
        gardenId: newId(),
        areaId: null,
        plantingId: null,
        text: 'Beans',
        date: isoDateSchema.parse('2026-06-01'),
        photoIds: [photo],
        harvestWeightG: 1021,
      },
    },
  ]);
  await mutate('journal_entries', id, { harvestWeightG: 1134 });
  await travel();
  expect(useHistory.getState().blocked).toBe('past');
  expect(await db.journal_entries.get(id)).toMatchObject({ deletedAt: null, harvestWeightG: 1134 });
  expect(await db.localPhotos.get(photo)).toEqual(bytes);
  expect(await db.pendingPhotos.count()).toBe(0);
});
