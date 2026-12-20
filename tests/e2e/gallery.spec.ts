import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setup } from './setupGarden.js';
test('gallery fits a 390px mobile viewport, passes serious accessibility checks, and has theme baselines', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/gallery');
  await expect(page.getByRole('heading', { name: /tools for a thoughtful garden/i })).toBeVisible();
  await expect(page.locator('.gallery-page')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.gallery-page')).toHaveJSProperty('scrollWidth', 390);

  const darkScan = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const darkSerious = darkScan.violations.filter(
    (issue) => issue.impact === 'serious' || issue.impact === 'critical',
  );

  await expect(page).toHaveScreenshot('gallery-dark.png', { fullPage: true, scale: 'css' });
  expect(darkSerious, JSON.stringify(darkSerious, null, 2)).toHaveLength(0);
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page.locator('.gallery-page')).toHaveAttribute('data-theme', 'light');

  const lightScan = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const lightSerious = lightScan.violations.filter(
    (issue) => issue.impact === 'serious' || issue.impact === 'critical',
  );
  await expect(page).toHaveScreenshot('gallery-light.png', { fullPage: true, scale: 'css' });
  expect(lightSerious, JSON.stringify(lightSerious, null, 2)).toHaveLength(0);
});

test('plant details sheet opens and is announced as a dialog', async ({ page }) => {
  await page.goto('/gallery');
  await page.getByRole('button', { name: 'Open planting details' }).click();
  await expect(page.getByRole('dialog', { name: 'Add to your garden' })).toBeVisible();
  await expect(page.getByLabel('Plant name')).toHaveValue('Sungold tomato');
  const scan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(
    scan.violations.filter((issue) => issue.impact === 'serious' || issue.impact === 'critical'),
  ).toHaveLength(0);
});

test('five tab routes load directly and switch without losing the app shell', async ({ page }) => {
  await page.goto('/');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(navigation.getByRole('link')).toHaveCount(5);
  await expect(page.getByRole('heading', { name: 'A good day to grow.' })).toBeVisible();

  await navigation.getByRole('link', { name: 'Plants' }).click();
  await expect(page.getByRole('heading', { name: 'Plant library' })).toBeVisible();
  await navigation.getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Garden plan' })).toBeVisible();
  await navigation.getByRole('link', { name: 'Journal' }).click();
  await expect(page.getByRole('heading', { name: 'Garden journal' })).toBeVisible();
  await navigation.getByRole('link', { name: 'More' }).click();
  await expect(page.getByRole('heading', { name: 'More', exact: true })).toBeVisible();

  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'Garden plan' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

test('search, open an unseen plant and edit placement offline', async ({ page, browserName }) => {
  const devtools = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  await devtools?.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto('/plants');
  await expect(page.getByText(/[\d,]+ plants/).first()).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveScreenshot('plants-mobile.png', { scale: 'css' });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await page.reload();
  const search = page.getByLabel('Search plants');
  await search.fill('delicata');
  const link = page.getByRole('link', { name: /delicata squash/i }).first();
  await expect(link).toBeVisible({ timeout: 10000 });
  const duration = await page.evaluate(
    () => performance.getEntriesByName('sproutscout.catalog.search').at(-1)?.duration ?? Infinity,
  );
  expect(duration).toBeLessThan(50);
  await devtools?.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await devtools?.detach();
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  const placeable = page.getByRole('button', { name: 'Has spacing and maturity', exact: true });
  await filters.click();
  await placeable.click();
  await expect(link).toHaveCount(0);
  await placeable.click();
  await link.click();
  await page.getByRole('button', { name: 'Add missing value' }).click();
  await expect(page.getByLabel('Your value')).toBeFocused();
  await page.getByLabel('Your value').fill('-4');
  await page.getByRole('button', { name: 'Save as yours' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Your value').fill('42');
  await page.getByRole('button', { name: 'Save as yours' }).click();
  await expect(page.getByText('Yours', { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.locator('.plant-detail-field').filter({ hasText: 'Spacing (in)' }).first(),
  ).toContainText('42 in');
  await page.getByRole('link', { name: 'Plant library' }).click();
  await expect(search).toHaveValue('delicata');
  await filters.click();
  await placeable.click();
  await expect(link).toContainText('42 in spacing');
  await expect(link).toContainText('Yours');
  await link.click();
  await page.getByRole('button', { name: 'Remove Spacing (in)' }).click();
  await expect(page.getByRole('button', { name: 'Add missing value' })).toBeVisible();
});

test('displays the opposite endpoint and a readable selected calendar', async ({ page }) => {
  await page.goto('/plants/black-walnut');
  await expect(page.getByText(/antagonist: Cherokee Purple/).first()).toBeVisible();
  await page.goto('/plants/cherokee-purple');
  await page.getByLabel('Planting calendar zone').selectOption('7');
  await expect(page.getByText('Sow indoors · February – March')).toBeVisible();
});

test('restores library filters and opens placement in the selected bed', async ({ page }) => {
  await setup(page);
  await page.getByRole('link', { name: 'Plants', exact: true }).click();
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  const zone = page.getByRole('button', { name: 'Remove Zone 7 filter' });
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await expect(zone).toBeVisible();
  await expect(page.getByText(/[\d,]+ of [\d,]+ plants/)).toBeVisible();
  await page.getByRole('button', { name: 'Show all', exact: true }).click();
  await expect(zone).toHaveCount(0);
  await page.getByRole('button', { name: 'Use garden zone' }).click();
  await expect(zone).toBeVisible();

  const search = page.getByLabel('Search plants');
  await search.fill('red leaf lettuce');
  await page
    .getByRole('link', { name: /^Red Leaf Lettuce/i })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Red Leaf Lettuce', exact: true })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('red leaf lettuce');
  await expect(zone).toBeVisible();

  await page.getByRole('button', { name: 'Plant Red Leaf Lettuce', exact: true }).click();
  const chooser = page.getByRole('dialog', { name: 'Choose a bed' });
  await chooser.getByRole('link', { name: 'Sunny bed' }).click();
  await expect(page.getByRole('button', { name: 'Place here' })).toBeVisible();
});

test('catalog API includes versioned gzip and conditional responses', async ({ request }) => {
  const full = await request.get('/api/catalog/full', { headers: { 'accept-encoding': 'gzip' } });
  expect(full.headers()['content-encoding']).toBe('gzip');
  expect(
    (
      await request.get('/api/catalog/full', {
        headers: { 'accept-encoding': 'gzip', 'if-none-match': full.headers().etag ?? '' },
      })
    ).status(),
  ).toBe(304);
  const version = await request.get('/api/catalog/version');
  expect(version.ok()).toBe(true);
  expect((await version.json()).plantCount).toBeGreaterThan(0);
  const index = await request.get('/api/catalog/index', { headers: { 'accept-encoding': 'gzip' } });
  expect(index.ok()).toBe(true);
  expect(index.headers()['content-encoding']).toBe('gzip');
  const notModified = await request.get('/api/catalog/index', {
    headers: { 'if-none-match': index.headers().etag ?? '' },
  });
  expect(notModified.status()).toBe(304);
});

test('manifest has installability fields and valid icons on localhost', async ({
  page,
  browserName,
}) => {
  await page.goto('/');
  const manifestResponse = await page.request.get('/manifest.webmanifest');
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe('SproutScout Home Garden Planner');
  expect(manifest.short_name).toBe('SproutScout');
  expect(manifest.start_url).toBe('/');
  expect(manifest.display).toBe('standalone');
  expect(manifest.theme_color).toBe('#0e1310');
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: '192x192' }),
      expect.objectContaining({ sizes: '512x512' }),
      expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
    ]),
  );
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBe(true);

  if (browserName !== 'chromium') return;
  const devtools = await page.context().newCDPSession(page);
  const inspection = await devtools.send('Page.getAppManifest');
  expect(inspection.errors ?? []).toEqual([]);
  await devtools.detach();
});

test('the app shell reloads from the service worker while offline', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'A good day to grow.' })).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, {
    timeout: 15_000,
  });
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'A good day to grow.' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Offline');
});
