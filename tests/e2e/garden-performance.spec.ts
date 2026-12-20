import { test, expect } from '@playwright/test';

test('300 plantings pan at 55 FPS on a throttled mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  test.setTimeout(60000);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.goto('/onboarding');
  await page.getByLabel('Display name').fill('Performance');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Garden name').fill('Benchmark garden');
  await page.getByLabel('Timezone').fill('America/Chicago');
  await page.getByLabel('USDA zone').fill('7a');
  await page.getByLabel('Last spring frost').fill('04-15');
  await page.getByLabel('First fall frost').fill('10-12');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Area name').fill('Benchmark bed');
  await page.getByLabel('Sun exposure').selectOption('full');
  await page.getByRole('button', { name: 'Create garden' }).click();
  await expect(page.getByRole('heading', { name: 'Benchmark garden' })).toBeVisible();

  const bedId = await page.evaluate(async () => {
    const request = indexedDB.open('sproutscout');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('areas', 'readwrite');
    const store = transaction.objectStore('areas');
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const get = store.getAll();
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
    });
    const area = rows.find((row) => row.name === 'Benchmark bed');
    if (!area) throw new Error('Onboarding bed was not found in IndexedDB');
    area.widthCm = 30 * 30.48;
    area.heightCm = 40 * 30.48;
    store.put(area);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
    return String(area.id);
  });

  await page.evaluate(async (areaId) => {
    const request = indexedDB.open('sproutscout');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(['areas', 'plantings', 'tasks'], 'readwrite');
    const store = transaction.objectStore('plantings');
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const encode = (value: number, length: number) => {
      let result = '';
      for (let i = 0; i < length; i++) {
        result = alphabet[value % 32]! + result;
        value = Math.floor(value / 32);
      }
      return result;
    };
    const timestamp = new Date().toISOString();
    const areaRequest = transaction.objectStore('areas').get(areaId);
    areaRequest.onsuccess = () => {
      const tasks = transaction.objectStore('tasks');
      for (let index = 1; index <= 1000; index++)
        tasks.put({
          id: encode(1_797_264_000_001, 10) + encode(index, 16),
          gardenId: areaRequest.result.gardenId,
          areaId,
          plantingId: encode(1_797_264_000_000, 10) + encode(1 + (index % 300), 16),
          type: 'water',
          title: 'Water ' + index,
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
          createdAt: timestamp,
          updatedAt: timestamp,
          deletedAt: null,
        });
    };
    const widthCm = 30 * 30.48;
    const heightCm = 40 * 30.48;
    for (let index = 1; index <= 300; index++) {
      store.put({
        id: `${encode(1_797_264_000_000, 10)}${encode(index, 16)}`,
        areaId,
        plantId: 'cherokee-purple',
        label: null,
        method: 'transplant',
        xCm: (index % 20) * (widthCm / 20) + 5,
        yCm: Math.floor((index - 1) / 20) * (heightCm / 15) + 5,
        regionPointsCm: null,
        regionPattern: null,
        quantity: 1,
        spacingCmOverride: null,
        sowIndoorDate: null,
        sowDate: '2020-04-15',
        transplantDate: '2020-05-15',
        harvestStart: null,
        harvestEnd: '2040-10-15',
        removeDate: '2040-10-15',
        status: 'growing',
        successionGroupId: null,
        notes: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        deletedAt: null,
      });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  }, bedId);

  await page.goto(`/garden/area/${bedId}`);
  const soil = page.locator('.soil');
  await expect(soil.locator('[data-plant]')).toHaveCount(300);
  const box = (await soil.boundingBox())!;
  const centerX = box.x + box.width / 2;
  const centerY = box.y + box.height / 2;

  // Do not include onboarding, IndexedDB seeding or initial rendering in timing.
  await page.mouse.move(centerX, centerY);
  await page.mouse.wheel(0, -350);
  await expect(page.getByLabel('Reset view')).toContainText('×');
  const measurement = page.evaluate(async () => {
    const svg = document.querySelector<SVGSVGElement>('.soil')!;
    const group = svg.querySelector('g[transform]')!;
    const startTransform = group.getAttribute('transform');
    const startedAt = performance.now();
    const deadline = startedAt + 2_000;
    let frames = 0;
    let changedFrames = 0;
    let previous = startTransform;
    await new Promise<void>((resolve) => {
      const sample = (time: number) => {
        frames++;
        const transform = group.getAttribute('transform');
        if (transform !== previous) changedFrames++;
        previous = transform;
        if (time >= deadline) resolve();
        else requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    return {
      fps: frames / ((performance.now() - startedAt) / 1_000),
      frames,
      changedFrames,
      startTransform,
    };
  });
  for (let turn = 0; turn < 9; turn++) {
    const direction = turn % 2 ? -1 : 1;
    await page.mouse.move(centerX, centerY);
    await page.mouse.down();
    for (let step = 1; step <= 12; step++)
      await page.mouse.move(centerX + direction * step * 3, centerY + (step % 2) * 2);
    await page.mouse.up();
  }
  const result = await measurement;
  const finalTransform = await soil.locator(':scope > g[transform]').getAttribute('transform');
  expect(finalTransform).not.toBe(result.startTransform);
  expect(result.changedFrames).toBeGreaterThan(0);
  console.info(`Garden pan benchmark: ${result.fps.toFixed(1)} FPS (${result.frames} frames)`);
  expect(result.fps).toBeGreaterThanOrEqual(55);
  await session.detach();
});
