import { createECDH, randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { startTestServer } from './global-setup.js';
import { setup } from './setupGarden.js';

const endpoint = 'https://fcm.googleapis.com/fcm/send/test-sproutscout-notifications';

async function mockPush(page: Page) {
  const clientKey = createECDH('prime256v1');
  const subscription = {
    endpoint,
    keys: {
      p256dh: clientKey.generateKeys().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
  await page.addInitScript((subscriptionJson) => {
    // Mobile WebKit emulates an iPhone in Safari. Simulate launch from the Home Screen.
    Object.defineProperty(navigator, 'standalone', {
      get: () => sessionStorage.getItem('mock-home-screen') !== 'false',
      configurable: true,
    });
    let permission: NotificationPermission = 'default';
    let requests = 0;
    const notification = {
      get permission() {
        return permission;
      },
      requestPermission: async () => {
        document.documentElement.dataset.permissionRequests = String(++requests);
        permission = 'granted';
        return permission;
      },
    };
    Object.defineProperty(window, 'Notification', { value: notification, configurable: true });
    let subscribed = false;
    const mockSubscription = {
      endpoint: subscriptionJson.endpoint,
      options: {},
      toJSON: () => subscriptionJson,
      unsubscribe: async () => {
        subscribed = false;
        document.documentElement.dataset.pushSubscribed = 'false';
        return true;
      },
    };
    const pushManager = {
      getSubscription: async () => (subscribed ? mockSubscription : null),
      subscribe: async () => {
        subscribed = true;
        document.documentElement.dataset.pushSubscribed = 'true';
        return mockSubscription;
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', {
      get: () => pushManager,
      configurable: true,
    });
  }, subscription);
}

async function signIn(page: Page, first: boolean) {
  await page.getByRole('button', { name: first ? 'Set up sync' : 'Sign in to sync' }).click();
  await page.getByLabel('Email', { exact: true }).fill('notifications@example.test');
  await page.getByLabel('Password', { exact: true }).fill('local-test-only-2026');
  await page
    .getByRole('button', { name: first ? 'Create account & sync' : 'Sign in', exact: true })
    .click();
  await expect(page.locator('#sync')).toContainText('Synced at', { timeout: 12000 });
}

test('notification preferences are opt-in and device subscriptions end at sign-out', async ({
  browser,
}) => {
  test.setTimeout(60000);
  const server = await startTestServer(0);
  const context = await browser.newContext({
    baseURL: server.url,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = async (input, init) =>
        input === '/api/weather/forecast'
          ? Response.json({ fetchedAt: new Date().toISOString(), hours: [] })
          : original(input, init);
    });
    await mockPush(page);
    await setup(page);
    await page.getByRole('link', { name: 'More', exact: true }).click();
    const settings = page.getByRole('region', { name: 'Notifications' });
    await expect(settings).toContainText('Sign in to device sync');
    await signIn(page, true);

    const morning = settings.getByRole('checkbox', { name: 'Morning digest when tasks are due' });
    const frost = settings.getByRole('checkbox', { name: 'Background frost alerts' });
    const enable = settings.getByRole('button', { name: 'Enable notifications on this device' });
    const disable = settings.getByRole('button', { name: 'Disable notifications on this device' });
    await expect(morning).not.toBeChecked();
    await expect(frost).not.toBeChecked();
    await expect(enable).toBeEnabled();
    await expect(page.locator('html')).not.toHaveAttribute('data-permission-requests', /./);

    const shortcuts = page.getByRole('navigation', { name: 'Settings sections' });
    await expect(shortcuts.getByRole('link')).toHaveCount(6);
    await shortcuts.getByRole('link', { name: 'Appearance' }).click();
    await page.getByLabel('Theme').selectOption('light');
    await expect(page.locator('.garden-app-shell')).toHaveAttribute('data-theme', 'light');
    await page.getByLabel('Display units').selectOption('metric');
    await shortcuts.getByRole('link', { name: 'Weather & alerts' }).click();
    const weather = page.locator('#weather');
    await weather.getByLabel('Forecast source').selectOption('live');
    await weather.getByLabel('Latitude').fill('41.123');
    await weather.getByLabel('Longitude').fill('-86.154');
    await weather.getByLabel('Warn at or below (°C)').fill('2');
    await weather.getByRole('button', { name: 'Save weather settings' }).click();
    await expect(weather).toContainText('Weather settings saved');
    await morning.check();
    await settings.getByLabel('Morning time').fill('07:45');
    await frost.check();
    await expect(settings.getByLabel('Latitude')).toHaveValue('');
    await settings.getByRole('button', { name: 'Copy weather location and threshold' }).click();
    await expect(settings.getByLabel('Latitude')).toHaveValue('41.12');
    await expect(settings.getByLabel('Longitude')).toHaveValue('-86.15');
    await expect(settings.getByLabel('Frost threshold (°F)')).toHaveValue('35.6');
    await expect(settings).not.toContainText('Notification preferences saved.');
    await expect(page.locator('html')).not.toHaveAttribute('data-permission-requests', /./);
    await settings.getByLabel('Latitude').fill('42.127');
    await settings.getByLabel('Longitude').fill('-87.156');
    await settings.getByLabel('Frost threshold (°F)').fill('30');
    await settings.getByRole('button', { name: 'Save notification preferences' }).click();
    await expect(settings).toContainText('Notification preferences saved.');
    await expect(weather.getByLabel('Latitude')).toHaveValue('41.12');
    await expect(page.locator('html')).not.toHaveAttribute('data-permission-requests', /./);
    await expect(settings.getByLabel('Latitude')).toHaveValue('42.13');
    await expect(settings.getByLabel('Longitude')).toHaveValue('-87.16');

    await enable.click();
    await expect(disable).toBeEnabled();
    await expect(page.locator('html')).toHaveAttribute('data-permission-requests', '1');
    await expect(page.locator('html')).toHaveAttribute('data-push-subscribed', 'true');
    await disable.click();
    await expect(enable).toBeEnabled();
    await expect(page.locator('html')).toHaveAttribute('data-push-subscribed', 'false');
    await enable.click();
    await expect(disable).toBeEnabled();

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(settings).toContainText('Sign in to device sync');
    await expect(page.locator('html')).toHaveAttribute('data-push-subscribed', 'false');
    await signIn(page, false);
    await expect(enable).toBeEnabled();
    await expect(morning).toBeChecked();
    await expect(frost).toBeChecked();
    await expect(settings.getByLabel('Morning time')).toHaveValue('07:45');
    await expect(settings.getByLabel('Frost threshold (°F)')).toHaveValue('30');

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
    });
    await page.evaluate(() => sessionStorage.setItem('mock-home-screen', 'false'));
    await page.reload();
    await expect(settings).toContainText('Add to Home Screen');
    await expect(enable).toHaveCount(0);
  } finally {
    await context.close();
    await server.close();
  }
});
