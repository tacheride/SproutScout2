import { availableParallelism } from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const mobileChromium = {
  ...devices['Pixel 7'],
  launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : {},
  viewport: { width: 390, height: 844 },
};
export default defineConfig({
  testDir: './tests/e2e',
  snapshotPathTemplate: '{testDir}/snapshots/{projectName}/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled' } },
  fullyParallel: false,
  // Sync and restore each open a second browser context. Bound contention
  // with mobile WebKit and the CPU-throttled catalog search on large hosts.
  workers: Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2))),
  reporter: 'list',
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium-performance',
      testMatch: /garden-performance\.spec\.ts$/,
      use: mobileChromium,
    },
    {
      name: 'chromium-mobile',
      testIgnore: /garden-performance\.spec\.ts$/,
      use: mobileChromium,
    },
    {
      name: 'webkit-mobile',
      testIgnore: /garden-performance\.spec\.ts$/, // CPU throttling requires Chromium CDP.
      use: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
    },
  ],
});
