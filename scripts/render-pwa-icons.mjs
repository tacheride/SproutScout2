import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const source = await readFile(resolve('public/icons/sprout.svg'), 'utf8');
const outputDirectory = resolve('public/icons');
await mkdir(outputDirectory, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 512, height: 512 },
    deviceScaleFactor: 1,
  });
  await page.setContent(`<style>html,body{margin:0;width:512px;height:512px}</style>${source}`);
  const icon = page.locator('svg');
  for (const size of [192, 512]) {
    await icon.evaluate((element, dimension) => {
      element.setAttribute('width', String(dimension));
      element.setAttribute('height', String(dimension));
    }, size);
    await icon.screenshot({ path: resolve(outputDirectory, `sprout-${size}.png`) });
  }
  await icon.evaluate((element) => {
    element.setAttribute('width', '512');
    element.setAttribute('height', '512');
    element.querySelector('rect')?.setAttribute('rx', '0');
  });
  await icon.screenshot({ path: resolve(outputDirectory, 'sprout-maskable-512.png') });
} finally {
  await browser.close();
}
