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
