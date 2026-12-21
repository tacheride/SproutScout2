import { test, expect, type Page } from '@playwright/test';
import { startTestServer } from './global-setup.js';
import { setup } from './setupGarden.js';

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
    await nav(a, 'Journal');
    await button(a, 'New entry').click();
    await a.getByLabel('Note', { exact: true }).fill('Morning harvest');
    await a.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
    await button(a, 'Save entry').click();
    await expect(a.getByText('Morning harvest')).toBeVisible();
    await nav(a, 'More');
    await connect(a, true);
    await b.goto('/more');
    await connect(b, false);
    await nav(b, 'Journal');
    await expect(b.getByText('Morning harvest')).toBeVisible();
    await expect(b.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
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
