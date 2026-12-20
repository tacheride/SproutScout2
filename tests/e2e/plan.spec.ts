import AxeBuilder from '@axe-core/playwright';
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
  await button(page, 'Filters').click();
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
  await button(page, 'Plan tools').click();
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
    await button(page, 'Calendar views and tools').click();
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
  await button(page, 'Calendar views and tools').click();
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
  await button(page, 'Calendar views and tools').click();
  await button(page, 'Month').click();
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

test('harvest weight is stored with completion and undone together', async ({ page }) => {
  await start(page);
  await button(page, 'Add task').click();
  const sheet = page.getByRole('dialog', { name: 'Add task' });
  await sheet.getByLabel('Title').fill('Pick beans');
  await sheet.getByLabel('Task type').selectOption('harvest');
  await button(page, 'Save task').click();
  await button(page, 'Complete Pick beans').click();
  await page.getByLabel('Pounds').fill('2');
  await page.getByLabel(/Harvest weight/).fill('4');
  await page.getByLabel('Add photos').setInputFiles('apps/web/public/icons/sprout-192.png');
  await button(page, 'Complete harvest').click();
  await expect(page.locator('.plan-task-done')).toContainText('Pick beans');
  const weights = () =>
    page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('sproutscout');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      try {
        return await new Promise<number[]>((resolve, reject) => {
          const query = db.transaction('journal_entries').objectStore('journal_entries').getAll();
          query.onsuccess = () =>
            resolve(query.result.filter((row) => !row.deletedAt).map((row) => row.harvestWeightG));
          query.onerror = () => reject(query.error);
        });
      } finally {
        db.close();
      }
    });
  expect((await weights())[0]).toBe(1021);
  await page.getByRole('status').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(button(page, 'Complete Pick beans')).toBeVisible();
  expect(await weights()).toEqual([]);
  await page.getByRole('link', { name: 'Journal' }).click();
  await button(page, 'Redo last edit').click();
  await expect(page.getByRole('article')).toContainText('Pick beans');
  await expect(page.getByAltText('Garden photo')).toHaveJSProperty('naturalWidth', 192);
});

test('plan restores task filters and the calendar window through reload and Back', async ({
  page,
}) => {
  await start(page);
  await add(page, 'Water mint');
  await button(page, 'Filters').click();
  const filters = page.getByRole('dialog', { name: 'Task filters and selection' });
  await filters.getByLabel('Filter by type').selectOption('other');
  await filters.getByRole('button', { name: 'Close', exact: true }).click();
  const filter = page.getByRole('button', { name: 'Clear type filter: Other' });
  await expect(filter).toBeVisible();
  await button(page, 'Calendar').click();
  const calendar = page.getByRole('region', { name: 'Garden calendar' });
  await button(page, 'Other').click();
  await button(page, 'Next four months').click();
  await expect(calendar).toContainText('Aug');
  await page.reload();
  await expect(button(page, 'Calendar')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Other')).toHaveAttribute('aria-pressed', 'true');
  await expect(calendar).toContainText('Aug');
  await page.goBack();
  await expect(calendar).toContainText('Apr');
  await page.goBack();
  await expect(button(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(filter).toBeVisible();
  await filter.click();
  const taskId = await page.locator('.plan-task-row').getAttribute('data-task-id');
  await page.goto(`/plan?task=${taskId}`);
  const task = page.getByRole('dialog', { name: 'Task details' });
  await expect(task).toContainText('Water mint');
  await task.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

test('plan tasks and calendar have no serious accessibility violations', async ({ page }) => {
  await start(page);
  await add(page, 'Water mint');
  for (const view of ['Tasks', 'Calendar']) {
    await button(page, view).click();
    for (const theme of ['dark', 'light']) {
      await page
        .locator('.garden-app-shell')
        .evaluate((el, theme) => el.setAttribute('data-theme', theme), theme);
      const scan = await new AxeBuilder({ page })
        .include('.plan')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        scan.violations
          .filter((v) => v.impact === 'serious' || v.impact === 'critical')
          .map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
        view + theme,
      ).toEqual([]);
    }
  }
});

test('Today dashboard connects tasks and journal and fits small screens', async ({ page }) => {
  await start(page);
  await button(page, 'Today').click();
  await expect(page.getByText('Set up weather')).toBeVisible();
  await add(page, 'Water mint');
  await button(page, 'Snooze Water mint for a day').click();
  await expect(page.getByText('Next six days', { exact: false })).toBeVisible();
  await expect(page.locator('a.today-line')).toHaveCount(3);
  await button(page, 'Log watering').click();
  await button(page, 'Save entry').click();
  await expect(page.getByRole('dialog', { name: 'Log watering' })).toBeHidden();
  await expect(page.getByText('Watered', { exact: true })).toBeVisible();
  await page.reload();
  await expect(button(page, 'Today')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Watered', { exact: true })).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('today.png'),
    scale: 'css',
    fullPage: true,
  });
  const scan = await new AxeBuilder({ page })
    .include('.plan')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await button(page, 'Complete Water mint').click();
  await expect(button(page, 'Complete Water mint')).toHaveCount(0);
  await button(page, 'All tasks').click();
  await expect(page.locator('.plan-task-done')).toContainText('1');
});
