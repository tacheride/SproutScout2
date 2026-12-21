import { expect, test } from '@playwright/test';
import { setup } from './setupGarden.js';

test('live forecast is opt-in, rounds coordinates and survives offline reload', async ({
  page,
}) => {
  const fetchedAt = '2026-05-12T19:00:00.000Z';
  await page.clock.setFixedTime(new Date(fetchedAt));
  const requests: unknown[] = [];
  // Intercept before the service worker. WebKit can bypass page.route for controlled pages.
  await page.exposeFunction('recordForecastRequest', (body: string) =>
    requests.push(JSON.parse(body)),
  );
  await page.addInitScript((time) => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (input !== '/api/weather/forecast') return original(input, init);
      await Reflect.get(window, 'recordForecastRequest')(String(init?.body));
      return Response.json({
        fetchedAt: time,
        hours: [
          ...Array.from({ length: 25 }, (_, i) => ({
            time: new Date(Date.parse(time) + i * 3600000).toISOString(),
            temperatureC: i === 12 ? -1 : 10,
            rainMm: i === 0 ? 100 : 1,
          })),
          { time: '2026-05-14T08:00:00Z', temperatureC: 8 },
        ],
      });
    };
  }, fetchedAt);
  await setup(page);
  await page.getByRole('link', { name: 'More', exact: true }).click();
  await page.getByLabel('Forecast source').selectOption('live');
  await page.getByLabel('Latitude').fill('41.1234');
  await page.getByLabel('Longitude').fill('-87.5678');
  expect(requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Save weather settings' }).click();
  const outlook = page.locator('.weather-outlook');
  await expect(outlook).toContainText('30.2 °F');
  expect(requests).toEqual([{ latitude: 41.12, longitude: -87.57 }]);
  await expect(outlook.getByText('Frost risk')).toHaveCount(1);
  await page.screenshot({
    path: test.info().outputPath('weather.png'),
    scale: 'css',
    fullPage: true,
  });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.context().setOffline(true);
  await page.reload();
  await expect(outlook).toContainText('Offline');
  await expect(outlook).toContainText('30.2 °F');
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  const summary = page.locator('.today-weather');
  await expect(summary).toContainText('This hour 50 °F');
  await expect(summary).toContainText('0.94 in');
  await expect(summary).toContainText('Frost risk');
  await expect(page.locator('.frost-banner')).toHaveCount(0);
  await summary.click();
  await page.clock.setFixedTime(new Date('2026-05-12T23:00:00.000Z'));
  await page.reload();
  await expect(outlook).toContainText('Saved forecast is out of date');
  await page.getByLabel('Forecast source').selectOption('off');
  await page.getByRole('button', { name: 'Save weather settings' }).click();
  await expect(outlook).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Forecast source')).toHaveValue('off');
  expect(requests).toHaveLength(1);
});
