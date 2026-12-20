import { test, expect } from '@playwright/test';
import { setup } from './setupGarden.js';
test('library growing plan follows the planting into the bed, Tasks and Calendar', async ({
  page,
}, info) => {
  await page.clock.setFixedTime(new Date('2026-03-12T15:00:00Z'));
  await setup(page);
  await page.goto('/plants/cherokee-purple');
  const plan = page.locator('.growing-plan');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await expect(plan).toContainText('Start seeds indoors');
  await expect(plan).toContainText('Feb 25');
  await expect(plan).toContainText('Apr 22–28');
  await expect(plan).toContainText('Apr 29');
  await expect(plan).toContainText('Jul 10');
  await expect(plan).toContainText('Apr–May');
  await page.screenshot({ path: info.outputPath('growing.png'), scale: 'css' });
  await click('Buy seedlings');
  await expect(plan).not.toContainText('Start seeds indoors');
  await click('One week later');
  await expect(plan).toContainText('Jul 17');
  await plan.getByRole('button', { name: /Harden off/ }).click();
  await click('Skip task');
  await click('Add custom task');
  await page.getByLabel('Task name').fill('Check cage ties');
  await click('Add to schedule');
  await click('Review planting');
  await page.getByRole('dialog').getByRole('link', { name: 'Sunny bed' }).click();
  await expect(plan).toContainText('Check cage ties');
  await expect(plan).toContainText('May 6');
  await expect(plan).not.toContainText('Start seeds indoors');
  await click('Place here');
  await expect(page.locator('.bed-inspector')).toBeVisible();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  const list = page.locator('.plan-task-list');
  await expect(list).toContainText('Check cage ties');
  await expect(list).toContainText('Prepare bed');
  await expect(
    list.locator('.plan-task-row').filter({ hasText: /Harden off|Start seeds/ }),
  ).toHaveCount(0);
  await expect(list.locator('.plan-task-row').filter({ hasText: 'Check plants' })).toHaveCount(5);
  await page.reload();
  await expect(list).toContainText('Check cage ties');
  await click('Calendar');
  await expect(page.locator('.crop-card')).toContainText('Cherokee Purple');
  await expect(page.locator('.crop-card')).not.toContainText('Harden off');
});
