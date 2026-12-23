import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { setup } from './setupGarden.js';

test('garden workflows have no serious or critical accessibility violations', async ({ page }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  async function scan(name: string) {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const issues = violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v) => v.nodes.map((n) => [v.id, n.target.join(' '), n.failureSummary].join(' ')));
    expect.soft(issues, name).toEqual([]);
  }
  await page.goto('/onboarding');
  await expect(page.getByLabel('Display name')).toBeVisible();
  await scan('onboarding');
  await setup(page);
  await scan('yard');
  await page.getByRole('link', { name: 'Open bed' }).click();
  await expect(page.locator('.soil')).toBeVisible();
  await scan('designer');
  await page.goto('/plants');
  await page.getByLabel('Search plants').fill('delicata');
  const detail = page.getByRole('link', { name: /delicata squash/i }).first();
  await expect(detail).toBeVisible();
  await scan('plant library');
  await detail.click();
  await expect(page.locator('#plant-detail-title')).toBeVisible();
  await scan('plant details');
  for (const [path, heading] of [
    ['plan', 'Garden plan'],
    ['journal', 'Garden journal'],
    ['more', 'More'],
  ] as const) {
    await page.goto('/' + path);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    if (path === 'more') await expect(page.locator('#sync')).toBeVisible();
    await scan(path);
  }
});
