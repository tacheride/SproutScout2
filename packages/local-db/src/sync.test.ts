import 'fake-indexeddb/auto';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { type Op } from '@sproutscout/shared';
import { db, mutate, newId, saveProfile, tickHlc, type Profile } from './index.js';
import { acknowledge, applyRemote, binding, link, unlink } from './sync.js';

const profile: Profile = { name: 'Sam', units: 'metric', theme: 'dark' };
beforeEach(async () => {
  await db.open();
  await saveProfile(profile, {
    name: 'Farm',
    timezone: 'UTC',
    hardinessZone: '7b',
    firstFallFrost: null,
    lastSpringFrost: null,
  });
});
afterEach(async () => {
  await db.delete();
});

async function start() {
  const garden = (await db.gardens.toArray())[0]!;
  const account = { householdId: garden.householdId, profile };
  await link(account, true);
  const session = (await binding())!;
  const seed = (await db.outbox.toArray())[0]!;
  await acknowledge(session, [seed]);
  return { garden, session, seed, account };
}
it('merges concurrent pending fields and advances the local clock without enqueuing remote work', async () => {
  const { garden, session, seed } = await start();
  await mutate('gardens', garden.id, { name: 'Sunny', hardinessZone: garden.hardinessZone });
  const pending = (await db.outbox.toArray())[0]!;
  expect(pending.patch).not.toHaveProperty('hardinessZone');
  const remote: Op = {
    ...seed,
    id: newId(),
    kind: 'patch',
    deviceId: 'remote',
    hlc: tickHlc(pending.hlc, Date.now() + 1000, 'remote'),
    patch: { hardinessZone: '8a' },
  };
  await applyRemote(session, [seed, remote], 2, new Map());
  expect(await db.gardens.get(garden.id)).toMatchObject({ name: 'Sunny', hardinessZone: '8a' });
  expect((await db.device_state.get('hlc'))!.value > remote.hlc).toBe(true);
  expect(await db.outbox.count()).toBe(1);
  await acknowledge(session, [pending]);
  await acknowledge(session, [pending]);
  expect(await db.outbox.count()).toBe(0);
  expect((await binding())?.cursor).toBe(2);
});
it('refuses an unrelated login, keeps a signed-out queue and ignores stale replies', async () => {
  const { session, garden, account } = await start();
  await unlink();
  await mutate('gardens', garden.id, { name: 'Unsent' });
  await expect(link({ ...account, householdId: newId() }, false)).rejects.toThrow(/another garden/);
  await link(account, false);
  const edits = await db.outbox.toArray();
  await expect(acknowledge(session, edits)).rejects.toThrow(/connection changed/);
  expect(await db.outbox.count()).toBe(1);
  expect((await db.gardens.get(garden.id))!.name).toBe('Unsent');
});
it('does not commit partial pulls or advance a cursor if a required photo is missing', async () => {
  const { session, seed, garden } = await start();
  const id = newId(),
    photo = newId();
  const now = new Date().toISOString();
  const journal: Op = {
    ...seed,
    id: newId(),
    rowId: id,
    table: 'journal_entries',
    patch: {
      id,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      date: '2026-05-14',
      text: 'Sprout',
      gardenId: garden.id,
      areaId: null,
      plantingId: null,
      photoIds: [photo],
      harvestWeightG: null,
    },
  };
  const remote: Op = {
    ...seed,
    id: newId(),
    kind: 'patch',
    hlc: tickHlc(seed.hlc, Date.now(), 'other'),
    patch: { name: 'Changed' },
  };
  await expect(applyRemote(session, [remote, journal], 3, new Map())).rejects.toThrow(
    /photo is missing/,
  );
  expect((await binding())?.cursor).toBe(0);
  expect((await db.gardens.get(garden.id))?.name).toBe('Farm');
  await applyRemote(session, [remote, journal], 3, new Map([[photo, new ArrayBuffer(10)]]));
  expect((await binding())?.cursor).toBe(3);
  expect(await db.journal_entries.count()).toBe(1);
  expect((await db.gardens.get(garden.id))?.name).toBe('Changed');
});
