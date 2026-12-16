import { expect, test } from '@playwright/test';

test('garden timeline shares its date between yard and bed and follows the garden timezone', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2028-03-01T01:00:00Z'));
  await page.goto('/onboarding');
  await page.getByLabel('Display name').fill('Alex');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Garden name').fill('Cedar yard');
  await page.getByLabel('Timezone').fill('America/Chicago');
  await page.getByLabel('Last spring frost').fill('04-15');
  await page.getByLabel('First fall frost').fill('10-12');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Area name').fill('Sunny bed');
  await page.getByRole('button', { name: 'Create garden' }).click();

  const timeline = page.getByRole('region', { name: 'Garden timeline' });
  const toggle = page.getByRole('button', { name: /Garden timeline,/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  const date = timeline.getByRole('slider', { name: 'Garden date' });
  await expect(date).toHaveAttribute('aria-valuetext', '2028-02-29');
  await expect(timeline.getByRole('img', { name: 'Last spring frost: Apr 15' })).toBeVisible();
  await expect(timeline.getByRole('img', { name: 'First fall frost: Oct 12' })).toBeVisible();

  await timeline.getByRole('button', { name: 'Next year' }).click();
  await expect(date).toHaveAttribute('aria-valuetext', '2029-02-28');
  await date.press('Home');
  await date.press('ArrowRight');
  await expect(date).toHaveAttribute('aria-valuetext', '2029-01-02');

  await page.getByRole('link', { name: 'Open bed' }).click();
  await expect(page.getByRole('heading', { name: 'Sunny bed' })).toBeVisible();
  await toggle.click();
  await expect(date).toHaveAttribute('aria-valuetext', '2029-01-02');
  const latency = await date.evaluate(async (slider) => {
    const input = slider as HTMLInputElement;
    const start = performance.now();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '2');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return {
      date: document.querySelector('.designer')?.getAttribute('data-garden-date'),
      elapsed: performance.now() - start,
    };
  });
  expect(latency.date).toBe('2029-01-03');
  expect(latency.elapsed).toBeLessThan(100);
  await timeline.getByRole('button', { name: 'Play timeline' }).click();
  await expect(date).not.toHaveAttribute('aria-valuetext', '2029-01-03');
  await timeline.getByRole('button', { name: 'Pause timeline' }).click();
  await expect(timeline.getByRole('button', { name: 'Play timeline' })).toBeVisible();
  await timeline.getByRole('button', { name: 'Today' }).click();
  await expect(date).toHaveAttribute('aria-valuetext', '2028-02-29');

  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Plants' })
    .click();
  await expect(page).toHaveURL(/\/plants$/);
  await expect(timeline).toHaveCount(0);
});
