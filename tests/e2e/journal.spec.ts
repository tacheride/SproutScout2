import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { setup } from './setupGarden.js';

test('journal keeps local photos, edits and harvest totals through reload and undo', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-12T02:00:00Z'));
  await setup(page);
  await page.getByRole('link', { name: 'Journal' }).click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await button('New entry').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel('Date', { exact: true })).toHaveValue('2026-05-11');
  await button('Save entry').click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await sheet.getByLabel('Area').selectOption({ label: 'Sunny bed' });
  await sheet.getByLabel('Note').fill('First peas');
  await sheet.getByLabel('Pounds').fill('2');
  await sheet.getByLabel('Harvest weight (oz)').fill('4');
  await sheet.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
  await button('Save entry').click();
  await expect(page.getByText('First peas')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('article')).toContainText('2 lb 4 oz');
  await expect(page.getByRole('article')).toContainText('Sunny bed');
  await expect(page.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
  await page.screenshot({ path: test.info().outputPath('journal.png'), scale: 'css' });
  await button('Harvests').click();
  await button('By area').click();
  await expect(page.getByRole('row', { name: /Sunny bed/ })).toContainText('2 lb 4 oz');
  await page.screenshot({ path: test.info().outputPath('harvests.png'), scale: 'css' });
  await button('By year').click();
  await expect(page.getByRole('row', { name: /2026/ })).toBeVisible();
  await button('Timeline').click();
  await button('Edit entry').click();
  await sheet.getByLabel('Note').fill('Peas after rain');
  await button('Remove').click();
  await button('Save entry').click();
  await expect(page.getByText('Peas after rain')).toBeVisible();
  await expect(page.getByAltText('Garden photo')).toHaveCount(0);
  await button('Undo last edit').click();
  await expect(page.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
  await button('Edit entry').click();
  page.once('dialog', (dialog) => dialog.accept());
  await button('Delete entry').click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await button('Undo last edit').click();
  await expect(page.getByText('First peas')).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')),
  ).toEqual([]);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});

test('journal year filters the timeline and all harvest totals offline', async ({ page }) => {
  await setup(page);
  await page.getByRole('link', { name: 'Journal' }).click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  for (const year of ['2025', '2026']) {
    await button('New entry').click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Date', { exact: true }).fill(year + '-05-02');
    await sheet.getByLabel('Note').fill('Peas in ' + year);
    await sheet.getByLabel('Pounds').fill('1');
    await button('Save entry').click();
    await expect(page.getByText('Peas in ' + year)).toBeVisible();
  }
  await page.getByLabel('Journal year').selectOption('2025');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Peas in 2025');
  await button('Harvests').click();
  await button('By year').click();
  await expect(page.getByRole('row', { name: /2025/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /2026/ })).toHaveCount(0);
  await page.getByLabel('Journal year').selectOption('');
  await expect(page.getByRole('row', { name: /2026/ })).toBeVisible();
});
