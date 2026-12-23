import { expect, type Page } from '@playwright/test';
export async function setup(page: Page) {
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
  await expect(page.getByLabel('Bed style')).toHaveCount(0);
  await page.getByLabel('Sun exposure').selectOption('full');
  await page.getByRole('button', { name: 'Create garden' }).click();
  await expect(page.getByRole('heading', { name: 'Cedar yard' })).toBeVisible();
}

export async function choosePlant(page: Page, name: string) {
  await page.getByRole('button', { name: /^(Choose a plant|Plant)$/ }).click();
  await page.getByLabel('Find a plant').fill(name);
  await page
    .getByRole('button', { name: 'Choose ' + name, exact: true })
    .first()
    .click();
  // Preserve coverage of the original quick placement and legacy schedule path.
  await page.getByRole('button', { name: 'Use basic dates' }).click();
}
export async function datesForTest(page: Page) {
  await page.getByLabel('Plant date', { exact: true }).fill('2026-05-01');
  await page.getByText('Placement options', { exact: true }).click();
  await page.getByLabel('Harvest end', { exact: true }).fill('2026-06-01');
}
