import { test, expect, type Page } from '@playwright/test';

async function setup(page: Page) {
  await page.goto('/onboarding');
  await page.getByLabel('Display name').fill('Alex');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Garden name').fill('Cedar yard');
  await page.getByLabel('Timezone').fill('America/Chicago');
  await page.getByLabel('USDA zone').fill('7a');
  await page.getByLabel('Last spring frost').fill('04-15');
  await page.getByLabel('First fall frost').fill('10-12');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Area name').fill('Sunny bed');
  await page.getByLabel('Sun exposure').selectOption('full');
  await page.getByRole('button', { name: 'Create garden' }).click();
  await expect(page.getByRole('heading', { name: 'Cedar yard' })).toBeVisible();
}
test('local profile, first area and garden settings persist', async ({ page }) => {
  await setup(page);
  await page.goto('/more');
  await page.getByRole('link', { name: /garden settings/i }).click();
  await expect(page.getByLabel('Display name')).toHaveValue('Alex');
  await page.getByLabel('Theme').selectOption('light');
  await page.getByLabel('Display units').selectOption('metric');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('USDA zone')).toHaveValue('7a');
  await page.getByLabel('Last spring frost').fill('02-30');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Last spring frost').fill('04-18');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page).toHaveURL(/\/garden$/);
  await page.reload();
  await expect(page.locator('.garden-app-shell')).toHaveAttribute('data-theme', 'light');
  await page.goto('/onboarding');
  await expect(page.getByLabel('Display units')).toHaveValue('metric');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Last spring frost')).toHaveValue('04-18');
});

test('five areas persist with shapes, movement, rotation, rename and undo', async ({ page }) => {
  await setup(page);
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  for (const [kind, shape] of [
    ['pot', 'circle'],
    ['tree', 'circle'],
    ['path', 'rect'],
    ['structure', 'polygon'],
  ] as const) {
    await click('Add area');
    await page.getByLabel('Area name').fill(kind);
    await page.getByRole('combobox', { name: 'Type' }).selectOption(kind);
    await page.getByLabel('Shape').selectOption(shape);
    await click('Save area');
  }
  await click('Move right');
  await click('Rotate area');
  await click('Edit');
  await page.getByLabel('Area name').fill('Deck');
  await click('Save area');
  await click('Remove area');
  await click('Undo');
  await expect(page.locator('.yard-map polygon')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.yard-map g[role]')).toHaveCount(5);
  await expect(page.locator('.yard-map circle:not(defs *)')).toHaveCount(2);
  await expect(page.locator('.yard-map polygon').locator('..')).toHaveAttribute(
    'transform',
    /rotate\(15/,
  );
  await expect(page.getByRole('button', { name: 'Select Deck' })).toBeVisible();
});
