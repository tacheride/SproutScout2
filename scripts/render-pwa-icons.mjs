import { chromium } from '@playwright/test';
import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// Frame the supplied compass mark without the wordmark at small icon sizes.
const logo = await readFile(resolve('examples/00_sprout_scout_logo.jpg'));
const source =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="288 216 448 448"><image width="1024" height="1024" href="data:image/jpeg;base64,' +
  logo.toString('base64') +
  '"/></svg>';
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
    element.setAttribute('viewBox', '252 180 520 520');
  });
  await icon.screenshot({ path: resolve(outputDirectory, 'sprout-maskable-512.png') });
  const png = await readFile(resolve(outputDirectory, 'sprout-192.png'));
  await writeFile(
    resolve(outputDirectory, 'sprout.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><image width="192" height="192" href="data:image/png;base64,' +
      png.toString('base64') +
      '"/></svg>',
  );
  for (const file of ['sprout.svg', 'sprout-192.png', 'sprout-512.png', 'sprout-maskable-512.png'])
    await copyFile(resolve(outputDirectory, file), resolve('apps/web/public/icons', file));
} finally {
  await browser.close();
}
