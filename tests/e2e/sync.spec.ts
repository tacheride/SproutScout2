import { test, expect, type Page } from '@playwright/test';
import { startTestServer } from './global-setup.js';
import { setup, choosePlant, datesForTest } from './setupGarden.js';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();
async function connect(page: Page, first: boolean) {
  await button(page, first ? 'Set up sync' : 'Sign in to sync').click();
  await page.getByLabel('Email', { exact: true }).fill('gardener@example.test');
  await page.getByLabel('Password', { exact: true }).fill('local-test-only-2026');
  await button(page, first ? 'Create account & sync' : 'Sign in').click();
  await expect(page.locator('#sync')).toContainText('Synced at', { timeout: 12000 });
}
async function inspect(page: Page) {
  await nav(page, 'Garden');
  await nav(page, 'Open bed');
  await page.locator('.soil [data-plant]').first().click();
  await page.getByLabel('Expand inspector').click();
  await expect(page.locator('.bed-inspector').getByLabel('Notes')).toBeVisible();
}
async function edit(page: Page, field: string, value: string) {
  const input = page.locator('.bed-inspector').getByLabel(field);
  await input.fill(value);
  await input.blur();
  await expect(page.locator('.garden-toast')).toContainText('Planting edited');
}
test('two local browsers synchronize journal photos and independent offline planting edits', async ({
  browser,
}) => {
  test.setTimeout(100000);
  const server = await startTestServer(0);
  const options = { baseURL: server.url, viewport: { width: 390, height: 844 }, hasTouch: true };
  const first = await browser.newContext(options);
  const second = await browser.newContext(options);
  try {
    const a = await first.newPage(),
      b = await second.newPage();
    await setup(a);
    await nav(a, 'Open bed');
    await a.getByRole('button', { name: /^(Choose a plant|Plant)$/ }).click();
    await a.getByLabel('Find a plant').fill('Minuet');
    await button(a, 'Choose Minuet').first().click();
    await button(a, 'Use basic dates').click();
    await a.getByLabel('Plant date', { exact: true }).fill('2026-05-01');
    await a.getByText('Placement options', { exact: true }).click();
    await a.getByLabel('Harvest end', { exact: true }).fill('2026-06-01');
    await button(a, 'Place here').click();
    await expect(a.locator('.soil [data-plant]')).toHaveCount(1);
    await nav(a, 'More');
    await connect(a, true);
    await b.goto('/more');
    await connect(b, false);
    const photos: string[] = [];
    b.on('request', (req) => {
      if (req.url().includes('/api/photos/')) photos.push(req.url());
    });
    await nav(b, 'Journal');
    await nav(a, 'Journal');
    await a.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await first.setOffline(true);
    await button(a, 'New entry').click();
    await a.getByLabel('Note', { exact: true }).fill('Morning harvest');
    await a.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
    await button(a, 'Save entry').click();
    await expect(a.getByText('Morning harvest')).toBeVisible();
    await expect(a.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
    await expect(b.getByText('Morning harvest')).toHaveCount(0);
    await nav(a, 'More');
    const queue = a.locator('#sync .sync-summary');
    await expect(queue).toContainText('Saved locally · waiting for connection');
    await expect(queue).toContainText('Last successful sync');
    await expect(queue).toContainText('queued · 1 photo');
    await expect(queue).not.toContainText('All changes saved and synced');
    await a.reload();
    await expect(queue).toContainText('Last successful sync');
    await expect(queue).toContainText('queued · 1 photo');
    await first.setOffline(false);
    await expect(b.getByText('Morning harvest')).toBeVisible({ timeout: 15000 });
    await expect(b.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
    await expect(queue).toContainText('All changes saved and synced');
    await expect(queue).not.toContainText('queued');
    expect(photos.length).toBeGreaterThan(0);
    expect(photos.every((url) => url.endsWith('?size=thumbnail'))).toBe(true);
    await button(b, 'Open full garden photo').click();
    await expect(b.getByAltText('Full garden photo')).toHaveJSProperty('naturalWidth', 192);
    expect(photos.at(-1)).not.toContain('?size=thumbnail');
    await button(b, 'Close photo').click();
    await nav(b, 'More');
    await expect(b.locator('.photo-storage')).toContainText('0 of 1 full photos');
    await b.getByLabel('Keep full photos offline on this device').check();
    await expect(b.locator('.photo-storage')).toContainText('1 of 1 full photos', {
      timeout: 15000,
    });
    await second.setOffline(true);
    await nav(b, 'Journal');
    await button(b, 'Open full garden photo').click();
    await expect(b.getByAltText('Full garden photo')).toHaveJSProperty('naturalWidth', 192);
    await button(b, 'Close photo').click();
    await second.setOffline(false);
    await Promise.all([inspect(a), inspect(b)]);
    await Promise.all([first.setOffline(true), second.setOffline(true)]);
    await edit(a, 'Notes', 'Near the gate');
    await edit(b, 'Quantity', '3');
    await first.setOffline(false);
    await nav(a, 'More');
    await expect(a.locator('#sync')).toContainText('Synced at', { timeout: 15000 });
    await second.setOffline(false);
    await expect(b.locator('.bed-inspector').getByLabel('Notes')).toHaveValue('Near the gate', {
      timeout: 15000,
    });
    await button(a, 'Sync now').click();
    await expect(a.locator('#sync')).toContainText('Synced at');
    await inspect(a);
    for (const page of [a, b]) {
      await expect(page.locator('.bed-inspector').getByLabel('Notes')).toHaveValue('Near the gate');
      await expect(page.locator('.bed-inspector').getByLabel('Quantity')).toHaveValue('3');
    }
    await edit(b, 'Notes', 'Moved to the fence');
    const notes = a.locator('.bed-inspector').getByLabel('Notes');
    await expect(notes).toHaveValue('Moved to the fence', { timeout: 15000 });
    await a.getByLabel('Close inspector').click();
    await button(a, 'Undo last edit').click();
    await expect(a.getByRole('alert').filter({ hasText: 'Undo stopped' })).toBeVisible();
    await button(a, 'Dismiss').click();
    await button(a, 'Edit history').click();
    await button(a, 'Skip this edit').click();
    await expect(button(a, 'Skip this edit')).toHaveCount(0);
    await a
      .getByRole('dialog', { name: 'Edit history' })
      .getByRole('button', { name: 'Close' })
      .click();
    await a.locator('.soil [data-plant]').first().click();
    await a.getByLabel('Expand inspector').click();
    await expect(notes).toHaveValue('Moved to the fence');
    await nav(b, 'More');
    await button(b, 'Sign out').click();
    await expect(button(b, 'Sign in to sync')).toBeVisible();
    await connect(b, false);
  } finally {
    await first.close();
    await second.close();
    await server.close();
  }
});

test('live sync reconnects to a restarted server and receives edits without a reload', async ({
  browser,
}) => {
  test.setTimeout(75000);
  const server = await startTestServer(0);
  const first = await browser.newContext({ baseURL: server.url });
  const second = await browser.newContext({ baseURL: server.url });
  try {
    const a = await first.newPage(),
      b = await second.newPage();
    await setup(a);
    await nav(a, 'More');
    await connect(a, true);
    await b.goto('/more');
    await connect(b, false);
    const live = async () => {
      for (const page of [a, b])
        await expect(page.locator('#sync')).toContainText('Live updates connected', {
          timeout: 15000,
        });
    };
    await live();
    const reopened = b.waitForResponse(
      (response) => response.url().endsWith('/api/sync/stream') && response.status() === 200,
    );
    await server.restart();
    await reopened;
    await live();
    await nav(b, 'Journal');
    await nav(a, 'Journal');
    await button(a, 'New entry').click();
    await a.getByLabel('Note', { exact: true }).fill('After restart');
    await button(a, 'Save entry').click();
    await expect(b.getByText('After restart')).toBeVisible({ timeout: 6000 });

    // An older browser still catches up using the periodic pull.
    await b.addInitScript(() => Object.defineProperty(window, 'EventSource', { value: undefined }));
    await b.goto('/more');
    await expect(b.locator('#sync')).toContainText('Checking periodically for updates');
    await nav(b, 'Journal');
    await button(a, 'New entry').click();
    await a.getByLabel('Note', { exact: true }).fill('Polling fallback');
    await button(a, 'Save entry').click();
    await expect(b.getByText('Polling fallback')).toBeVisible({ timeout: 16000 });
  } finally {
    await first.close();
    await second.close();
    await server.close();
  }
});

test('two offline completions count one harvest, retain photos and allow weight review', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const server = await startTestServer(0);
  const first = await browser.newContext({ baseURL: server.url });
  const second = await browser.newContext({ baseURL: server.url });
  try {
    const a = await first.newPage(),
      b = await second.newPage();
    await setup(a);
    await nav(a, 'Plan');
    await button(a, 'Add task').click();
    const sheet = a.getByRole('dialog', { name: 'Add task' });
    await sheet.getByLabel('Title').fill('Pick beans');
    await sheet.getByLabel('Task type').selectOption('harvest');
    await button(a, 'Save task').click();
    await expect(button(a, 'Complete Pick beans')).toBeVisible();
    await nav(a, 'More');
    await connect(a, true);
    await b.goto('/more');
    await connect(b, false);
    for (const page of [a, b]) {
      await nav(page, 'Plan');
      await expect(button(page, 'Complete Pick beans')).toBeVisible();
      await page.context().setOffline(true);
      await button(page, 'Complete Pick beans').click();
      await page.getByLabel('Pounds').fill('2');
      await page.getByLabel(/Harvest weight/).fill(page === a ? '4' : '8');
      await page.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
      await button(page, 'Complete harvest').click();
      await expect(page.locator('.plan-task-done')).toContainText('Pick beans');
      await nav(page, 'Journal');
      await expect(page.getByRole('article')).toHaveCount(1);
    }
    await first.setOffline(false);
    await nav(a, 'More');
    await expect(a.locator('#sync')).toContainText('Synced at', { timeout: 15000 });
    await nav(a, 'Journal');
    await second.setOffline(false);
    for (const page of [a, b]) {
      await expect(page.getByText(/Check harvest weight/)).toBeVisible({ timeout: 18000 });
      await expect(page.getByRole('article')).toHaveCount(1);
      await expect(page.getByAltText('Garden photo')).toHaveCount(2);
      await button(page, 'Harvests').click();
      await expect(page.getByRole('table')).toContainText('Total harvested · 2 lb 4 oz');
      await button(page, 'Timeline').click();
    }
    await button(b, 'Edit entry').click();
    await b.getByLabel(/Harvest weight/).fill('8');
    await button(b, 'Save entry').click();
    await expect(a.getByText(/Check harvest weight/)).toHaveCount(0, { timeout: 15000 });
    await expect(a.getByRole('article')).toContainText('2 lb 8 oz');
  } finally {
    await first.close();
    await second.close();
    await server.close();
  }
});

test('a restored server pauses uploads and the original server accepts queued edits on retry', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const server = await startTestServer(0);
  const context = await browser.newContext({ baseURL: server.url });
  try {
    const page = await context.newPage();
    await setup(page);
    await nav(page, 'More');
    await connect(page, true);
    await nav(page, 'Journal');
    await context.setOffline(true);
    await button(page, 'New entry').click();
    await page.getByLabel('Note', { exact: true }).fill('Queued before restore');
    await button(page, 'Save entry').click();
    await expect(page.getByText('Queued before restore')).toBeVisible();
    await nav(page, 'More');
    await server.useBackup();
    let posts = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/api/sync/push')) posts++;
    });
    await context.setOffline(false);
    await expect(page.locator('#sync')).toContainText('Recovery needed', { timeout: 15000 });
    await expect(page.getByRole('link', { name: 'garden backup', exact: true })).toBeVisible();
    expect(posts).toBe(0);
    await nav(page, 'Journal');
    await expect(page.getByText('Queued before restore')).toBeVisible();
    await nav(page, 'More');
    await server.restart();
    await button(page, 'Retry original server').click();
    await expect(page.locator('#sync')).toContainText('Synced at', { timeout: 15000 });
    await expect(page.locator('#sync')).toContainText('Live updates connected', { timeout: 15000 });
    expect(posts).toBeGreaterThan(0);
    const fresh = await browser.newPage({ baseURL: server.url });
    try {
      await fresh.goto('/more');
      await connect(fresh, false);
      await nav(fresh, 'Journal');
      await expect(fresh.getByText('Queued before restore')).toBeVisible();
    } finally {
      await fresh.close();
    }
  } finally {
    await context.close();
    await server.close();
  }
});

test('an interrupted photo upload retries the same photo after a lost acknowledgement', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const server = await startTestServer(0);
  const a = await browser.newPage({ baseURL: server.url });
  const b = await browser.newPage({ baseURL: server.url });
  try {
    await setup(a);
    await nav(a, 'More');
    await connect(a, true);
    await b.goto('/more');
    await connect(b, false);
    await nav(b, 'Journal');
    await nav(a, 'Journal');
    // Drop the reply after the actual server has accepted the bytes. Reload restores fetch.
    await a.evaluate(() => {
      const original = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const result = await original(input, init);
        if (init?.method === 'PUT' && String(input).startsWith('/api/photos/') && result.ok) {
          document.documentElement.dataset.lostPhoto = String(input);
          throw new TypeError('Upload response lost');
        }
        return result;
      };
    });
    await button(a, 'New entry').click();
    await a.getByLabel('Note', { exact: true }).fill('Rain after planting');
    await a.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
    await button(a, 'Save entry').click();
    await expect(a.getByText('Rain after planting')).toBeVisible();
    await nav(a, 'More');
    const queue = a.locator('#sync .sync-summary');
    await expect(queue).toContainText('Sync needs attention', { timeout: 15000 });
    await expect(queue).toContainText('queued · 1 photo');
    const lost = await a.locator('html').getAttribute('data-lost-photo');
    expect(lost).toMatch(/^\/api\/photos\//);
    await expect(b.getByText('Rain after planting')).toHaveCount(0);
    const retry = a.waitForResponse(
      (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname === lost,
    );
    await a.reload();
    expect((await retry).ok()).toBe(true);
    await expect(queue).toContainText('All changes saved and synced', { timeout: 15000 });
    await expect(queue).not.toContainText('queued');
    await expect(b.getByText('Rain after planting')).toHaveCount(1, { timeout: 15000 });
    await button(b, 'Open full garden photo').click();
    await expect(b.getByAltText('Full garden photo')).toHaveJSProperty('naturalWidth', 192);
  } finally {
    await a.close();
    await b.close();
    await server.close();
  }
});

test('two devices generate one frost task offline and a late creation preserves completion', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const server = await startTestServer(0);
  const a = await browser.newPage({ baseURL: server.url });
  const b = await browser.newPage({ baseURL: server.url });
  try {
    for (const page of [a, b]) await page.clock.setFixedTime(new Date('2026-05-12T19:00:00Z'));
    await setup(a);
    await nav(a, 'Open bed');
    await choosePlant(a, 'Cherokee Purple');
    await datesForTest(a);
    await button(a, 'Place here').click();
    await expect(a.locator('.bed-inspector')).toBeVisible();
    await nav(a, 'More');
    await connect(a, true);
    await b.goto('/more');
    await connect(b, false);
    const title = 'Protect plants from frost';
    const complete = (page: Page) => button(page, 'Complete ' + title);
    for (const page of [a, b]) {
      await page.context().setOffline(true);
      await page.getByLabel('Forecast source').selectOption('manual');
      await page.getByLabel(/Tonight/).fill('32');
      await page.getByLabel(/Tomorrow/).fill('46');
      await button(page, 'Save weather settings').click();
      await expect(page.locator('.weather-outlook')).toContainText('Cherokee Purple · Sunny bed');
      await nav(page, 'View Plan');
      await expect(complete(page)).toHaveCount(1);
    }
    await complete(a).click();
    await expect(a.locator('.plan-task-done')).toContainText(title);
    await expect(complete(b)).toHaveCount(1);
    for (const page of [a, b]) {
      await nav(page, 'More');
      await expect(page.locator('#sync .sync-summary')).toContainText('queued');
      await page.context().setOffline(false);
      await expect(page.locator('#sync .sync-summary')).toContainText(
        'All changes saved and synced',
        { timeout: 15000 },
      );
    }
    for (const page of [a, b]) {
      await nav(page, 'Plan');
      await page.reload();
      await expect(page.locator('.plan-task-done').getByText(title, { exact: true })).toHaveCount(
        1,
        { timeout: 15000 },
      );
      await expect(complete(page)).toHaveCount(0);
    }
  } finally {
    await a.close();
    await b.close();
    await server.close();
  }
});
