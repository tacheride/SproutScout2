import 'fake-indexeddb/auto';
import { stagePage, stagePhotos, commitPull, discardPull } from './pull.js';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { type Op } from '@sproutscout/shared';
import { db, mutate, newId, saveProfile, tickHlc, type Profile } from './index.js';
import { acknowledge, binding, link, unlink } from './sync.js';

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
  const run = Date.now() + ':test';
  await stagePage(run, { ops: [seed], nextCursor: 1, hasMore: true }, 0);
  await stagePage(run, { ops: [remote], nextCursor: 2, hasMore: false }, 1);
  expect(await db.pullRows.count()).toBe(1);
  await commitPull(session, run, 2);
  await discardPull(run);
  expect(await db.pullRows.count()).toBe(0);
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
  const run = Date.now() + ':test';
  await stagePage(run, { ops: [remote, journal], nextCursor: 3, hasMore: false }, 0);
  await expect(commitPull(session, run, 3)).rejects.toThrow(/photo is missing/);
  expect((await binding())?.cursor).toBe(0);
  expect((await db.gardens.get(garden.id))?.name).toBe('Farm');
  await stagePhotos(run, async () => ({ jpeg: new ArrayBuffer(10), fullBytes: 42 }));
  await commitPull(session, run, 3);
  expect((await db.photoPreviews.get(photo))?.fullBytes).toBe(42);
  expect((await binding())?.cursor).toBe(3);
  expect(await db.journal_entries.count()).toBe(1);
  expect((await db.gardens.get(garden.id))?.name).toBe('Changed');
});

it('stages a multi-page snapshot atomically, retaining pending edits and newer fields', async () => {
  const { garden, session, seed } = await start();
  const run = Date.now() + ':large';
  const rows = Array.from({ length: 205 }, (_, i) => {
    const rowId = i ? newId() : garden.id;
    const data = { ...garden, id: rowId };
    return {
      table: 'gardens' as const,
      rowId,
      seq: i + 1,
      data,
      clocks: Object.fromEntries(Object.keys(data).map((k) => [k, seed.hlc])),
    };
  });
  for (let i = 0; i < rows.length; i += 100) {
    const page = rows.slice(i, i + 100);
    await stagePage(
      run,
      { rows: page, nextCursor: page.at(-1)!.seq, hasMore: i + 100 < rows.length },
      i,
    );
  }
  expect(await db.gardens.count()).toBe(1);
  await mutate('gardens', garden.id, { name: 'Still local' });
  const latest = rows[1]!;
  await stagePage(
    run,
    {
      rows: [
        {
          ...latest,
          seq: 206,
          data: { ...latest.data, name: 'Changed' },
          clocks: { ...latest.clocks, name: tickHlc(seed.hlc, Date.now(), 'other') },
        },
      ],
      nextCursor: 206,
      hasMore: false,
    },
    205,
  );
  await commitPull(session, run, 206);
  expect(await db.gardens.count()).toBe(205);
  expect((await db.gardens.get(garden.id))?.name).toBe('Still local');
  expect((await db.gardens.get(latest.rowId))?.name).toBe('Changed');
  expect((await binding())!.cursor).toBe(206);
  await discardPull(run);
});

it('rejects malformed snapshots and does not publish a stale tab’s staged records', async () => {
  const { garden, session, seed } = await start();
  const run = Date.now() + ':stale';
  const row = {
    table: 'gardens' as const,
    rowId: garden.id,
    seq: 2,
    data: garden,
    clocks: { id: seed.hlc },
  };
  await expect(stagePage(run, { rows: [row], nextCursor: 3, hasMore: false }, 0)).rejects.toThrow(
    'cursor',
  );
  expect(await db.pullRows.count()).toBe(0);
  await stagePage(run, { rows: [row], nextCursor: 2, hasMore: false }, 0);
  await unlink();
  await expect(commitPull(session, run, 2)).rejects.toThrow('connection changed');
  await discardPull(run);
});
