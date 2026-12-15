import { test, expect, type Page } from '@playwright/test';
import { setup } from './setupGarden.js';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function start(page: Page) {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await setup(page);
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await expect(button(page, 'Add task')).toBeVisible();
}
async function add(page: Page, name: string, repeat = '') {
  await button(page, 'Add task').click();
  const sheet = page.getByRole('dialog', { name: 'Add task' });
  await sheet.getByLabel('Title').fill(name);
  if (repeat) await sheet.getByLabel('Repeat', { exact: false }).first().selectOption(repeat);
  await sheet.getByRole('button', { name: 'Save task' }).click();
  await expect(sheet).not.toBeVisible();
  await expect(button(page, name).first()).toBeVisible();
}
test('task list works offline with snooze, complete and bulk edits', async ({ page }) => {
  await start(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await page.reload();
  for (const title of ['Water mint', 'Pull weeds', 'Feed peas']) await add(page, title);
  await button(page, 'Snooze Water mint for a day').click();
  await expect(page.getByText(/Snoozed/).first()).toBeVisible();
  await button(page, 'Complete Pull weeds').click();
  await expect(button(page, 'Complete Pull weeds')).toHaveCount(0);
  await button(page, 'Select tasks').click();
  for (const title of ['Water mint', 'Feed peas']) await page.getByLabel('Select ' + title).check();
  await button(page, 'Complete selected').click();
  await expect(page.locator('.plan-task-done')).toContainText('3');
  await page.reload();
  await expect(page.locator('.plan-task-done')).toContainText('3');
});
test('daily tasks are materialized once and export as iCalendar', async ({ page }) => {
  await start(page);
  await add(page, 'Check seedlings', 'daily');
  await expect(button(page, 'Check seedlings')).toHaveCount(30);
  await page.reload();
  await expect(button(page, 'Check seedlings')).toHaveCount(30);
  const download = page.waitForEvent('download');
  await button(page, 'Export calendar').click();
  expect((await download).suggestedFilename()).toBe('sproutscout.ics');
});
test('calendar views fit a phone and open tasks for rescheduling', async ({ page }) => {
  await start(page);
  await add(page, 'Water mint');
  await button(page, 'Calendar').click();
  const calendar = page.getByRole('region', { name: 'Garden calendar' });
  for (const view of ['Month', 'Week', 'Agenda', 'Bed timeline']) {
    await button(page, view).click();
    await expect(calendar).toContainText(view === 'Bed timeline' ? 'Sunny bed' : 'Water mint');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await expect(calendar).toHaveScreenshot(
      'plan-' + view.toLowerCase().replace(' ', '-') + '.png',
      { scale: 'css' },
    );
  }
  await button(page, 'Agenda').click();
  await calendar.getByText('Water mint', { exact: false }).first().click();
  await button(page, '+7d').click();
  await button(page, 'Reschedule').click();
  await expect(page.getByRole('dialog')).toContainText('2026-05-12 → 2026-05-19');
  await button(page, 'Apply changes').click();
  await button(page, 'Tasks').click();
  await expect(page.locator('.plan-task-meta time')).toHaveAttribute('datetime', '2026-05-19');
});

test('desktop drag reviews a task change before writing it', async ({ page }) => {
  await start(page);
  await add(page, 'Water mint');
  await page.setViewportSize({ width: 1100, height: 880 });
  await button(page, 'Calendar').click();
  const source = page.locator('[draggable=true][title="Water mint"]').first();
  const target = page.locator('.plan-cal-cell[data-date="2026-05-15"]');
  for (const decision of ['Cancel', 'Apply changes']) {
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    await source.dispatchEvent('dragstart', { dataTransfer: transfer });
    await target.dispatchEvent('dragover', { dataTransfer: transfer });
    await target.dispatchEvent('drop', { dataTransfer: transfer });
    await expect(page.getByRole('dialog')).toContainText('2026-05-12 → 2026-05-15');
    await button(page, decision).click();
    await transfer.dispose();
  }
  await button(page, 'Tasks').click();
  await expect(page.locator('.plan-task-meta time')).toHaveAttribute('datetime', '2026-05-15');
});
