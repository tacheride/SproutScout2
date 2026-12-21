import { expect, test, type Page } from '@playwright/test';
import { startTestServer } from './global-setup.js';
import { setup } from './setupGarden.js';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const nav = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();
const password = 'local-test-only-2026';

async function addTask(page: Page, title: string, assignee?: string) {
  await button(page, 'Add task').click();
  const sheet = page.getByRole('dialog', { name: 'Add task' });
  await sheet.getByLabel('Title').fill(title);
  if (assignee) await sheet.getByLabel('Assignee').selectOption({ label: assignee });
  await sheet.getByRole('button', { name: 'Save task', exact: true }).click();
  await expect(sheet).not.toBeVisible();
}

test('two household accounts can assign tasks and see who completed them', async ({ browser }) => {
  test.setTimeout(100000);
  const server = await startTestServer(0);
  const options = { baseURL: server.url, viewport: { width: 390, height: 844 }, hasTouch: true };
  const ownerContext = await browser.newContext(options);
  const memberContext = await browser.newContext(options);
  try {
    const owner = await ownerContext.newPage();
    const member = await memberContext.newPage();
    await setup(owner);
    await nav(owner, 'More');
    await button(owner, 'Set up sync').click();
    await owner.getByLabel('Email', { exact: true }).fill('owner@example.test');
    await owner.getByLabel('Password', { exact: true }).fill(password);
    await button(owner, 'Create account & sync').click();
    const ownerSync = owner.locator('#sync');
    await expect(ownerSync).toContainText('Synced at', { timeout: 12000 });
    const inviteCode = await ownerSync.getByLabel('Invite code', { exact: true }).inputValue();

    await member.goto('/more');
    await button(member, 'Join household').click();
    await member.getByLabel('Display name', { exact: true }).fill('Sam Rivera');
    await member.getByLabel('Invite code', { exact: true }).fill(inviteCode);
    await member.getByLabel('Email', { exact: true }).fill('member@example.test');
    await member.getByLabel('Password', { exact: true }).fill(password);
    await button(member, 'Join & sync').click();
    await expect(member.locator('#sync')).toContainText('Synced at', { timeout: 12000 });
    await button(owner, 'Sync now').click();
    await expect(ownerSync).toContainText('Sam Rivera', { timeout: 12000 });

    await Promise.all([nav(owner, 'Plan'), nav(member, 'Plan')]);
    await addTask(owner, 'Water mint', 'Sam Rivera');
    await addTask(owner, 'Pull weeds', 'Sam Rivera');
    await expect(member.getByText('Assigned to Sam Rivera', { exact: true })).toHaveCount(2, {
      timeout: 12000,
    });
    await expect(member.locator('.plan-task-avatar').first()).toHaveText('SR');

    await addTask(member, 'Feed peas');
    await button(member, 'Feed peas').click();
    const taskDetails = member.getByRole('dialog', { name: 'Task details' });
    await taskDetails.getByLabel('Assignee').selectOption({ label: 'Sam Rivera' });
    await taskDetails.getByRole('button', { name: 'Close', exact: true }).click();
    const peas = owner.locator('.plan-task-row').filter({ hasText: 'Feed peas' });
    await expect(peas).toContainText('Assigned to Sam Rivera', { timeout: 12000 });
    await button(owner, 'Complete Feed peas').click();

    await expect(button(member, 'Complete Feed peas')).toHaveCount(0, { timeout: 12000 });
    const memberCompleted = member.locator('.plan-task-done');
    await memberCompleted.locator('summary').click();
    await expect(memberCompleted.getByText(/Completed by Alex/)).toBeVisible();

    await memberContext.setOffline(true);
    await button(member, 'Filters').click();
    await button(member, 'Select tasks').click();
    for (const task of ['Water mint', 'Pull weeds'])
      await member.getByLabel(`Select ${task}`).check();
    await button(member, 'Complete selected').click();
    await expect(memberCompleted.getByText(/Completed by Sam Rivera/)).toHaveCount(2);
    await memberContext.setOffline(false);

    const ownerCompleted = owner.locator('.plan-task-done');
    await ownerCompleted.locator('summary').click();
    await expect(ownerCompleted.getByText(/Completed by Sam Rivera/)).toHaveCount(2, {
      timeout: 15000,
    });
    await button(owner, 'Water mint').click();
    const completedDetails = owner.getByRole('dialog', { name: 'Task details' });
    await expect(completedDetails.getByText(/Completed by Sam Rivera/)).toBeVisible();
    await expect(completedDetails.locator('time')).toHaveAttribute(
      'datetime',
      /^\d{4}-\d{2}-\d{2}T/,
    );
  } finally {
    await ownerContext.close();
    await memberContext.close();
    await server.close();
  }
});
