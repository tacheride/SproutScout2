import 'fake-indexeddb/auto';
import { test, expect, afterEach } from 'vitest';
import { db, newId, type Edit } from '@sproutscout/local-db';
import { isoDateSchema, type Planting } from '@sproutscout/shared';
import { change, travel, useHistory } from './history.js';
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
  useHistory.setState({ past: [], future: [], error: '', notice: '' });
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
