import { expect, test } from '@playwright/test';
import { setup } from './setupGarden.js';

test('restores a garden and journal photo in another browser context', async ({
  page,
  browser,
}) => {
  await setup(page);
  await page.getByRole('link', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Area').selectOption({ label: 'Sunny bed' });
  await editor.getByLabel('Note').fill('Peas from the backup');
  await editor.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
  await editor.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByText('Peas from the backup')).toBeVisible();
  await page.getByRole('link', { name: 'More' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download garden backup' }).click();
  const file = test.info().outputPath('garden.zip');
  await (await download).saveAs(file);

  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const fresh = await other.newPage();
    await fresh.goto('/more');
    const picker = fresh.getByLabel('Garden backup file');
    await picker.setInputFiles({
      name: 'bad.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('invalid'),
    });
    await expect(fresh.getByText('Choose a valid SproutScout ZIP backup.')).toBeVisible();
    await expect(fresh.getByRole('heading', { name: 'Restore preview' })).toHaveCount(0);
    await picker.setInputFiles(file);
    await expect(fresh.getByRole('heading', { name: 'Restore preview' })).toBeVisible();
    await expect(fresh.getByText('1 photo file')).toBeVisible();
    await fresh.getByRole('button', { name: 'Cancel restore' }).click();
    await expect(fresh.getByRole('heading', { name: 'Restore preview' })).toHaveCount(0);
    await picker.setInputFiles(file);
    const safety = fresh.waitForEvent('download');
    await fresh.getByRole('button', { name: 'Replace garden' }).click();
    expect((await safety).suggestedFilename()).toMatch(/^sproutscout-before-restore-.*\.zip$/);
    await expect(fresh.getByText(/Garden restored/)).toBeVisible();
    await fresh.getByRole('link', { name: 'Journal', exact: true }).click();
    await expect(fresh.getByText('Peas from the backup')).toBeVisible();
    await expect(fresh.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
    await fresh.reload();
    await expect(fresh.getByRole('article')).toContainText('Sunny bed');
  } finally {
    await other.close();
  }
});
