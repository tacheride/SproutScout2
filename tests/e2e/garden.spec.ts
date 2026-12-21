import { test, expect, type Page } from '@playwright/test';

import { setup } from './setupGarden.js';
test('first area saves without the secure-context UUID API', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'randomUUID', { value: undefined });
  });
  await setup(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Select Sunny bed' })).toBeVisible();
});

test('local profile, first area and garden settings persist', async ({ page }) => {
  await setup(page);
  await page.goto('/more');
  await page.getByRole('link', { name: /garden settings/i }).click();
  await expect(page.getByLabel('Display name')).toHaveValue('Alex');
  await page.getByLabel('Theme').selectOption('light');
  await page.getByLabel('Display units').selectOption('metric');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('USDA zone')).toHaveValue('7a');
  await page.getByLabel('Last spring frost').fill('02-30');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Last spring frost').fill('04-18');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page).toHaveURL(/\/garden$/);
  await page.reload();
  await expect(page.locator('.garden-app-shell')).toHaveAttribute('data-theme', 'light');
  await page.goto('/onboarding');
  await expect(page.getByLabel('Display units')).toHaveValue('metric');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Last spring frost')).toHaveValue('04-18');
});

test('five areas persist with shapes, movement, rotation, rename and undo', async ({ page }) => {
  await setup(page);
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  for (const [kind, shape] of [
    ['pot', 'circle'],
    ['tree', 'circle'],
    ['path', 'rect'],
    ['structure', 'polygon'],
  ] as const) {
    await click('Add area');
    await page.getByLabel('Area name').fill(kind);
    await page.getByRole('combobox', { name: 'Type' }).selectOption(kind);
    await page.getByLabel('Shape').selectOption(shape);
    await click('Save area');
  }
  await click('Edit layout');
  await click('Move right');
  await click('Rotate area');
  await click('Edit');
  await page.getByLabel('Area name').fill('Deck');
  await click('Save area');
  await click('Remove area');
  await expect(page.locator('.yard-map polygon')).toHaveCount(0);
  await expect(page.locator('.garden-toast')).toContainText('Area removed');
  await click('Undo');
  await expect(page.locator('.yard-map polygon')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.yard-map g[role]')).toHaveCount(5);
  await expect(page.locator('.yard-map circle:not(defs *)')).toHaveCount(2);
  await expect(page.locator('.yard-map polygon').locator('..')).toHaveAttribute(
    'transform',
    /rotate\(15/,
  );
  await expect(page.getByRole('button', { name: 'Select Deck' })).toBeVisible();
});

test('landscape presets can be placed, resized, undone and restored without a form', async ({
  page,
}) => {
  await setup(page);
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await click('Add area');
  await click('Place tree');
  const tree = page.getByRole('button', { name: 'Select Tree 1' });
  const crown = tree.locator('circle');
  await expect(crown).toHaveAttribute('r', '76.2');
  await expect(page.locator('.yard-map text')).toHaveCount(0);
  const before = await tree.getAttribute('transform');
  const box = (await crown.boundingBox())!;
  const x = box.x + box.width * 0.72,
    y = box.y + box.height * 0.72;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 14, y + 12, { steps: 4 });
  await page.mouse.up();
  await expect(tree).not.toHaveAttribute('transform', before!);
  await expect(crown).toHaveAttribute('r', '76.2');
  await click('Undo last edit');
  await expect(tree).toHaveAttribute('transform', before!);
  await expect(crown).toHaveAttribute('r', '76.2');
  await click('Enlarge object');
  await expect(crown).toHaveAttribute('r', '95.25');
  for (const kind of ['tree', 'structure', 'path', 'pot']) {
    await click('Add area');
    await click('Place ' + kind);
  }
  await expect(page.getByRole('button', { name: 'Select Pot 1' })).toBeVisible();
  await page.reload();
  await expect(crown).toHaveAttribute('r', '95.25');
  await expect(page.getByRole('button', { name: 'Select Tree 2' })).toBeVisible();
  await expect(page.locator('.yard-map g[role]')).toHaveCount(6);
});

test('large structures do not shrink the growing area view', async ({ page }) => {
  await setup(page);
  const map = page.locator('.yard-map');
  const original = await map.getAttribute('viewBox');
  await page.getByRole('button', { name: 'Add area' }).click();
  await page.getByRole('combobox', { name: 'Type', exact: true }).selectOption('structure');
  await page.getByLabel('Width (ft)').fill('70');
  await page.getByLabel('Length (ft)').fill('40');
  await page.getByRole('button', { name: 'Save area' }).click();
  await expect(page.getByRole('button', { name: 'Growing areas' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(map).toHaveAttribute('viewBox', original!);
  await page.getByRole('button', { name: 'Whole yard' }).click();
  await expect(map).not.toHaveAttribute('viewBox', original!);
  await page.getByRole('button', { name: 'Growing areas' }).click();
  await expect(map).toHaveAttribute('viewBox', original!);
});

test('bed style persists and can change without replacing the bed', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Add area' }).click();
  await page.getByLabel('Area name').fill('Herbs');
  await page.getByLabel('Bed style').selectOption('ground');
  await page.getByRole('button', { name: 'Save area' }).click();
  await expect(page.getByRole('button', { name: 'Select Herbs' })).toHaveAttribute(
    'data-bed',
    'ground',
  );
  const target = page.getByRole('button', { name: 'Select Sunny bed' });
  await expect(target).toHaveAttribute('data-bed', 'raised');
  await target.click();
  await page.getByRole('button', { name: 'Edit layout' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Bed style').selectOption('ground');
  await page.getByRole('button', { name: 'Save area' }).click();
  await expect(target).toHaveAttribute('data-bed', 'ground');
  await page.reload();
  await expect(target).toHaveAttribute('data-bed', 'ground');
  await page.getByRole('link', { name: 'Open bed' }).click();
  await expect(page.getByText(/Ground bed · 4 ft × 8 ft/)).toBeVisible();
});

async function openBed(page: Page) {
  await setup(page);
  await page.getByRole('link', { name: 'Open bed' }).click();
  await expect(page.locator('.soil')).toBeVisible();
}
test('touch zoom and viewport limits', async ({ page, browserName }) => {
  await openBed(page);
  const svg = page.locator('.soil'),
    box = (await svg.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    const points = (r: number) => [
      { id: 1, x: x - r, y },
      { id: 2, x: x + r, y },
    ];
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(22) });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(52) });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByLabel('Reset view')).toContainText('×');
    await page.getByLabel('Reset view').click();
    await session.detach();
  }
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect(page.getByLabel('Reset view')).toContainText('1.5×');
  if (browserName === 'chromium') {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -4000);
  } else await svg.dispatchEvent('wheel', { deltaY: -4000, clientX: x, clientY: y });
  await expect(page.getByLabel('Reset view')).toContainText('8.0×');
});

async function choosePlant(page: Page, name: string) {
  await page.getByRole('button', { name: /^(Choose a plant|Plant)$/ }).click();
  await page.getByLabel('Find a plant').fill(name);
  await page
    .getByRole('button', { name: 'Choose ' + name, exact: true })
    .first()
    .click();
  // Preserve coverage of the original quick placement and legacy schedule path.
  await page.getByRole('button', { name: 'Use basic dates' }).click();
}
async function datesForTest(page: Page) {
  await page.getByLabel('Plant date', { exact: true }).fill('2026-05-01');
  await page.getByText('Placement options', { exact: true }).click();
  await page.getByLabel('Harvest end', { exact: true }).fill('2026-06-01');
}
test('three plants show live conflicts', async ({ page }, info) => {
  await openBed(page);
  for (const [name, status] of [
    ['Cherokee Purple', 'Good'],
    ['Minuet', 'Crowded'],
    ['Fennel Bronze', 'Antagonist'],
  ] as const) {
    await choosePlant(page, name);
    if (name === 'Cherokee Purple')
      await expect(page.getByLabel('Plant date', { exact: true })).toHaveValue(/-04-01$/);
    await datesForTest(page);
    await page.addStyleTag({ content: '.placement-feedback{filter:grayscale(1)}' });
    await expect(page.locator('.placement-feedback')).toContainText(status);
    await page
      .locator('.placement-feedback')
      .screenshot({ scale: 'css', path: info.outputPath(status + '.png') });
    await page
      .getByRole('button', { name: status === 'Good' ? 'Place here' : 'Place with warning' })
      .click();
  }
  await expect(page.locator('.soil [data-plant]')).toHaveCount(3);
});

async function addMinuet(page: Page) {
  await openBed(page);
  await choosePlant(page, 'Minuet');
  await datesForTest(page);
  await page.getByRole('button', { name: 'Place here' }).click();
  await expect(page.locator('.soil [data-plant]')).toHaveCount(1);
}
test('hold and drag moves a planting', async ({ page, browserName }) => {
  await addMinuet(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  const token = page.locator('.soil [data-plant]');
  const before = await token.getAttribute('transform');
  const box = (await token.boundingBox())!,
    x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  if (browserName === 'chromium') {
    const c = await page.context().newCDPSession(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await expect(page.locator('.drag-readout')).toBeVisible();
    await page.evaluate(() => {
      const output = document.querySelector('.drag-readout')!;
      document.addEventListener(
        'pointermove',
        () => {
          const start = performance.now();
          const watcher = new MutationObserver(() => {
            watcher.disconnect();
            performance.measure('plant drag', { start, end: performance.now() });
          });
          watcher.observe(output, { characterData: true, childList: true, subtree: true });
        },
        { once: true, capture: true },
      );
    });
    await c.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - 45 }],
    });
    await page.waitForFunction(() => performance.getEntriesByName('plant drag').length > 0);
    const latency = await page.evaluate(
      () => performance.getEntriesByName('plant drag')[0]!.duration,
    );
    console.info('Plant drag response', latency, 'ms');
    expect(latency).toBeLessThan(100);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(page.locator('.drag-readout')).toBeVisible();
    await page.mouse.move(x, y - 45);
    await page.mouse.up();
  }
  await expect(token).not.toHaveAttribute('transform', before!);
});

test('inspector snaps and persists planting edits', async ({ page, browserName }) => {
  await addMinuet(page);
  const sheet = page.locator('.bed-inspector');
  await expect(sheet).toHaveAttribute('data-snap', 'peek');
  if (browserName === 'chromium') {
    const c = await page.context().newCDPSession(page);
    const b = (await page.locator('.inspector-identity').boundingBox())!,
      x = b.x + 24,
      y = b.y + 20;
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const step of [25, 65])
      await c.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - step }],
      });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else await page.getByLabel('Expand inspector').click();
  await expect(sheet).toHaveAttribute('data-snap', 'half');
  await page.getByLabel('Expand inspector').click();
  await expect(sheet).toHaveAttribute('data-snap', 'full');
  await sheet.getByLabel('Notes').fill('Garden trial');
  await sheet.getByLabel('Notes').press('Tab');
  await expect(page.locator('.garden-toast')).toContainText('Planting edited');
  await page.reload();
  await page.locator('.soil [data-plant]').tap();
  await page.getByLabel('Expand inspector').click();
  await expect(sheet.getByLabel('Notes')).toHaveValue('Garden trial');
});

test('keyboard placement and move with grayscale list', async ({ page }, info) => {
  await openBed(page);
  await page.setViewportSize({ width: 1320, height: 920 });
  await page.getByRole('button', { name: /^(Choose a plant|Plant)$/ }).click();
  const search = page.getByLabel('Find a plant');
  await search.focus();
  await page.keyboard.type('Cherokee Purple');
  await page
    .getByRole('button', { name: 'Choose Cherokee Purple', exact: true })
    .first()
    .press('Enter');
  await expect(page.locator('.map-panel')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const plant = page.locator('.soil [data-plant]');
  await expect(plant).toHaveCount(1);
  const before = await plant.getAttribute('transform');
  await plant.press('Enter');
  await plant.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(plant).not.toHaveAttribute('transform', before!);
  await page.getByRole('button', { name: 'Planting list' }).press('Enter');
  await page.addStyleTag({ content: '.workspace{filter:grayscale(1)}' });
  await expect(page.locator('.planting-list')).toContainText('✓ Good');
  await expect(page.locator('.planting-list')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ scale: 'css', path: info.outputPath('grayscale.png') });
  await plant.press('Delete');
  await expect(plant).toHaveCount(0);
});

test('grid fills a 4 by 8 bed as one edit', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await openBed(page);
  test.setTimeout(60000);
  await choosePlant(page, 'Koji');
  await datesForTest(page);
  await page.getByRole('button', { name: 'Fill region' }).click();
  await expect(page.getByText(/32 available · 0 blocked/)).toBeVisible();
  await page.getByRole('button', { name: 'Apply 32 plants' }).click();
  const plants = page.locator('.soil [data-plant]');
  await expect(plants).toHaveCount(32, { timeout: 15000 });
  await expect(page.locator('.soil [data-plant][aria-label*="Crowded"]')).toHaveCount(0);
  await page.getByLabel('Undo last edit').click();
  await expect(plants).toHaveCount(0, { timeout: 15000 });
  await page.getByRole('button', { name: 'Edit history' }).click();
  const history = page.getByRole('dialog', { name: 'Edit history' });
  await expect(history).toContainText('Filled 32 spots');
  await history.getByRole('button', { name: 'Redo' }).click();
  await expect(plants).toHaveCount(32, { timeout: 15000 });
  await history.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Back to yard' }).click();
  await expect(page.locator('.yard-map [data-crop="Koji"][data-ghost="false"]')).toHaveCount(32);
  await expect(page.locator('.yard-crops')).toContainText('Koji × 32');
  const first = page.locator('.today-item').first();
  await expect(first).toContainText('32 left');
  await first.getByRole('button', { name: /Complete one of 32 tasks/ }).click();
  await expect(first).toContainText('31 left');
});

test('tomato schedule previews a week shift and travels with the planting', async ({ page }) => {
  await openBed(page);
  await choosePlant(page, 'Cherokee Purple');
  await datesForTest(page);
  await page.getByRole('button', { name: 'Place here' }).click();
  await page.getByLabel('Expand inspector').click();
  const tasks = page.locator('.inspector-tasks');
  await expect(tasks).toContainText('Harden off Cherokee Purple');
  await expect(tasks).toContainText('Harvest Cherokee Purple');
  const later = page.getByLabel('Transplant date 7 days later');
  await later.click();
  const dialog = page.getByRole('dialog', { name: 'Review schedule changes' });
  await expect(dialog).toContainText('2026-04-24 → 2026-05-01');
  await expect(dialog).toContainText('Move · Plant Cherokee Purple');
  await dialog.getByText('Cancel').click();
  const date = page.getByLabel('Transplant date', { exact: true });
  await expect(date).toHaveValue('2026-05-01');
  await later.click();
  await dialog.getByText('Apply changes').click();
  await expect(date).toHaveValue('2026-05-08');
  await expect(tasks).toContainText('May 8, 2026');
  await page.getByLabel('Close inspector').click();
  await page.getByLabel('Undo last edit').click();
  await page.locator('.soil [data-plant]').tap();
  await page.getByLabel('Expand inspector').click();
  await expect(date).toHaveValue('2026-05-01');
  await expect(tasks).toContainText('May 1, 2026');
});

test('bed timeline label sticks and a bar opens the planting', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await addMinuet(page);
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  await page.getByRole('button', { name: 'Calendar views and tools' }).click();
  await page.getByRole('button', { name: 'Bed timeline' }).click();
  const label = page.getByText('Sunny bed', { exact: true });
  const x = (await label.boundingBox())!.x;
  const track = page.locator('.plan-cal-timeline');
  await track.evaluate((el) => {
    el.scrollLeft = 245;
  });
  await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200);
  expect((await label.boundingBox())!.x).toBeCloseTo(x);
  await page.locator('.plan-cal-bar').click();
  await expect(page.locator('.bed-inspector')).toContainText('Minuet');
});

test('missing maturity hint clears when plant care supplies the value', async ({ page }) => {
  await openBed(page);
  const areaURL = page.url();
  await choosePlant(page, 'Lettuce (Valerianella locusta)');
  await datesForTest(page);
  await page.getByRole('button', { name: 'Place here' }).click();
  await expect(page.locator('.schedule-hint')).toContainText('days to maturity');
  await page.getByLabel('Expand inspector').click();
  await page.getByRole('link', { name: 'Edit plant care' }).click();
  await page.getByRole('button', { name: 'Add missing value' }).click();
  await page.getByLabel('Your value').fill('35');
  await page.getByRole('button', { name: 'Save as yours' }).click();
  await expect(page.getByRole('button', { name: 'Add missing value' })).toHaveCount(0);
  await page.goto(areaURL);
  const marker = page.locator('.soil [data-plant]');
  await marker.tap();
  await expect(page.locator('.bed-inspector')).toBeVisible();
  await expect(page.locator('.schedule-hint')).toHaveCount(0);
  await page.getByLabel('Expand inspector').click();
  await expect(page.locator('.inspector-tasks')).toContainText('Harvest Lettuce');
});

test('dragging a bed bar shifts the whole interval and its generated tasks', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await addMinuet(page);
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  await page.getByRole('button', { name: 'Calendar views and tools' }).click();
  await page.getByRole('button', { name: 'Bed timeline' }).click();
  const bar = page.locator('.plan-cal-bar'),
    track = page.locator('[data-bed-track]');
  const rect = (await track.boundingBox())!;
  const dt = await page.evaluateHandle(() => new DataTransfer());
  const at = (day: number) => ({
    dataTransfer: dt,
    clientX: Math.round(rect.x + (rect.width * (day + 0.5)) / 365),
  });
  await bar.dispatchEvent('dragstart', at(125));
  await track.dispatchEvent('dragover', at(132));
  await track.dispatchEvent('drop', at(132));
  const review = page.getByRole('dialog', { name: 'Review schedule changes' });
  await expect(review).toContainText('2026-05-01 → 2026-05-08');
  await expect(review).toContainText('2026-06-01 → 2026-06-08');
  await review.getByText('Apply changes').click();
  await expect(bar).toHaveAttribute('title', /May 8/);
  await bar.click();
  await page.getByLabel('Expand inspector').click();
  await expect(page.locator('.inspector-tasks')).toContainText('May 8, 2026');
});

test('zone indoor window supplies a reminder when the frost offset is missing', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-03-12T15:00:00Z'));
  await openBed(page);
  await choosePlant(page, 'Gourmet Gold Dill');
  await page.getByLabel('Plant date', { exact: true }).fill('2026-05-05');
  await page.getByRole('button', { name: 'Place here' }).click();
  await expect(page.locator('.bed-inspector')).toBeVisible();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  const seed = page
    .locator('.plan-task-row')
    .filter({ hasText: 'Start seeds for Gourmet Gold Dill' });
  await expect(seed).toContainText('Feb–Mar');
  await expect(seed.locator('time')).toHaveAttribute('datetime', '2026-02-01');
  await page.reload();
  await expect(seed).toHaveCount(1);
});

test('season calendar filters by scheduled task types and shows planting details', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await openBed(page);
  await choosePlant(page, 'Cherokee Purple');
  await page.getByLabel('Plant date', { exact: true }).fill('2026-05-22');
  await page.getByText('Placement options', { exact: true }).click();
  await page.getByLabel('Harvest end', { exact: true }).fill('2026-08-31');
  await page.getByRole('button', { name: 'Place here' }).click();
  await expect(page.locator('.bed-inspector')).toBeVisible();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('.plan-task-list')).toContainText('Start indoors · Zone 7a · Feb–Mar');
  await expect(page.locator('.plan-task-list')).toContainText('Harden off May 15 – May 21');
  await click('Add task');
  const sheet = page.getByRole('dialog', { name: 'Add task' });
  await sheet.getByLabel('Title').fill('Water seedlings');
  await sheet.getByLabel('Task type').selectOption('water');
  await click('Save task');
  await expect(sheet).toBeHidden();
  await click('Calendar');
  const crop = page.locator('.crop-card');
  await expect(crop).toContainText('Sunny bed');
  await expect(crop.locator('summary')).toContainText('Transplant · Zone 7a · Apr–May');
  await expect(crop.locator('summary')).toContainText('Feb 25');
  await expect(page.locator('.season-upcoming')).toContainText('Water seedlings');
  await expect(page).toHaveScreenshot('plan-season.png', { scale: 'css' });
  await click('Water');
  await expect(crop).toHaveCount(0);
  await expect(page.locator('.season-task')).toContainText('Water seedlings');
  await click('Harden off');
  await crop.locator('summary').click();
  await expect(crop.locator('.season-task')).toHaveCount(1);
  await expect(crop).toContainText('May 15');
  await crop.locator('.season-task').click();
  await expect(page.getByRole('dialog')).toContainText('Sunny bed');
  await click('Close');
  await click('All');
  await expect(crop.locator('.season-task')).toHaveCount(3);
  await expect(crop.locator('.season-task').first()).toContainText(
    'Start seeds for Cherokee Purple',
  );
  await click('Next four months');
  await expect(page.locator('.season-filters')).toContainText('Harvest');
  await expect(page.locator('.season-filters')).not.toContainText('Water');
  await click('Back to today');
  await click('Open planting');
  await expect(page.locator('.bed-inspector')).toContainText('Cherokee Purple');
});

test('six lettuce succession rounds undo together and schedule planting and harvest', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await openBed(page);
  await choosePlant(page, 'Red Leaf Lettuce');
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await page.getByLabel('Planting method').selectOption('direct');
  await click('Plan succession');
  await page.getByLabel('First planting date').fill('2026-04-15');
  await page.getByLabel('Interval (days)').fill('10');
  await click('Preview rounds');
  await expect(page.getByLabel(/Succession preview: 6 available/)).toBeVisible();
  await expect(page.locator('.series-list li')).toHaveCount(6);
  await expect(page.locator('.series-list li').last()).toContainText('2026-07-24');
  await click('Apply 6 rounds');
  await expect(page.locator('.bed-tools')).toContainText('6 plantings');
  await page.getByLabel('Undo last edit').click();
  await expect(page.locator('.bed-tools')).toContainText('0 plantings');
  await click('Edit history');
  await page
    .getByRole('dialog', { name: 'Edit history' })
    .getByRole('button', { name: 'Redo' })
    .click();
  await expect(page.locator('.bed-tools')).toContainText('6 plantings');
  await page.reload();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await click('Calendar');
  const cards = page.locator('.crop-card');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('6 rounds');
  await cards.locator('summary').click();
  const rounds = cards.locator('.season-round');
  await expect(rounds).toHaveCount(6);
  await expect(cards.locator('.season-task')).toHaveCount(17);
  await expect(rounds.first().locator('.season-task time')).toHaveText([
    'Apr 15',
    'Jun 4',
    'Jun 18',
  ]);
  await expect(rounds.last().locator('.season-task time')).toHaveText(['Jun 4', 'Jul 24']);
  await expect(page.locator('.season-extras:not(.season-upcoming)')).toHaveCount(0);
  await click('Next four months');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.season-task')).toContainText('Clear');
  await expect(cards.locator('.season-task time')).toHaveText('Aug 7');
});
test('rotation links last year’s potato from tomato preview and inspector without blocking', async ({
  page,
}) => {
  await openBed(page);
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await choosePlant(page, 'Yukon Gold Potato');
  await page.getByLabel('Plant date', { exact: true }).fill('2025-05-01');
  await page.getByText('Placement options', { exact: true }).click();
  await page.getByLabel('Harvest end', { exact: true }).fill('2025-08-10');
  await click('Place here');
  await click('Close inspector');
  await expect(page.locator('.rotation-history summary')).toContainText('Crop rotation');
  await choosePlant(page, 'Cherokee Purple');
  await datesForTest(page);
  const earlier = page.getByRole('button', { name: /Inspect Yukon Gold Potato/ });
  await expect(earlier).toBeVisible();
  await click('Place here');
  await click('Expand inspector');
  await earlier.click();
  await expect(page.locator('.bed-inspector')).toContainText('Yukon Gold Potato');
});

test('map first actions stay above navigation on phones and beside the map on desktop', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await setup(page);
  const widths = [
    [320, 640],
    [390, 844],
    [1280, 800],
  ] as const;
  async function reachable(label: string, role: 'link' | 'button') {
    const target = page.getByRole(role, { name: label, exact: true });
    await expect(target).toBeVisible();
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(
          () =>
            target.evaluate((el) => {
              const rect = el.getBoundingClientRect();
              return (
                document.documentElement.scrollWidth <= innerWidth &&
                rect.top >= 0 &&
                rect.bottom <= innerHeight &&
                [0.1, 0.5, 0.9].every((f) =>
                  [0.1, 0.9].every((y) =>
                    el.contains(
                      document.elementFromPoint(rect.x + rect.width * f, rect.y + rect.height * y),
                    ),
                  ),
                )
              );
            }),
          { message: label + ' should be fully reachable at ' + width + 'px' },
        )
        .toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await reachable('Open bed', 'link');
  await page.getByRole('link', { name: 'Open bed' }).click();
  await choosePlant(page, 'Red Leaf Lettuce');
  await reachable('Place here', 'button');
  await page.getByRole('button', { name: 'Plan succession' }).click();
  await page.getByLabel('First planting date').fill('2026-05-12');
  await page.getByRole('button', { name: 'Preview rounds' }).click();
  await reachable('Apply 6 rounds', 'button');
  await page.getByRole('button', { name: 'Apply 6 rounds' }).click();
  await expect(page.locator('.bed-tools')).toContainText('6 plantings');
  await page.getByRole('link', { name: 'Back to yard' }).click();
  const complete = page.getByRole('button', { name: 'Complete Plant Red Leaf Lettuce' });
  await complete.click();
  await expect(complete).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo last edit' }).click();
  await expect(complete).toBeVisible();
  await page.locator('.yard-task').first().click();
  await expect(page.getByRole('dialog', { name: 'Task details' })).toContainText(
    'Red Leaf Lettuce',
  );
});

test('local frost warnings use the outdoor planting and keep a single completed task', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-12T19:00:00Z'));
  let requests = 0;
  page.on('request', (r) => {
    if (r.url().includes('/api/weather/')) requests++;
  });
  await openBed(page);
  await choosePlant(page, 'Cherokee Purple');
  await datesForTest(page);
  await page.getByRole('button', { name: 'Place here' }).click();
  await expect(page.locator('.bed-inspector')).toBeVisible();
  await page.getByRole('link', { name: 'More', exact: true }).click();
  await page.getByLabel('Forecast source').selectOption('manual');
  await page.getByLabel(/Tonight/).fill('32');
  await page.getByLabel(/Tomorrow/).fill('46');
  await page.getByRole('button', { name: 'Save weather settings' }).click();
  await expect(page.locator('.weather-outlook')).toContainText('Cherokee Purple · Sunny bed');
  await page.getByRole('link', { name: 'View Plan' }).click();
  const task = page.getByRole('button', {
    name: 'Complete Protect plants from frost',
    exact: true,
  });
  await expect(task).toHaveCount(1);
  await page.reload();
  await expect(task).toHaveCount(1);
  await task.click();
  await expect(page.locator('.plan-task-done')).toContainText('Protect plants from frost');
  await page.reload();
  await expect(page.locator('.plan-task-done')).toContainText('Protect plants from frost');
  await expect(task).toHaveCount(0);
  await page.locator('.frost-banner').click();
  await expect(page.getByLabel('Forecast source')).toHaveValue('manual');
  expect(requests).toBe(0);
});

test('Today preselects the planting and bed when logging an estimated harvest', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-12T15:00:00Z'));
  await openBed(page);
  await choosePlant(page, 'Cherokee Purple');
  await page.getByLabel('Plant date', { exact: true }).fill('2026-05-22');
  await page.getByText('Placement options', { exact: true }).click();
  await page.getByLabel('Harvest end', { exact: true }).fill('2026-08-31');
  await page.getByRole('button', { name: 'Place here' }).click();
  await expect(page.locator('.bed-inspector')).toBeVisible();
  await page.getByRole('link', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByText('No harvest windows open today.')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-08-31T15:00:00Z'));
  await page.reload();
  await page.getByRole('button', { name: 'Log harvest for Cherokee Purple' }).click();
  const sheet = page.getByRole('dialog', { name: 'Record harvest' });
  await expect(sheet.locator('option:checked')).toHaveText(['Sunny bed', /Cherokee Purple/]);
  await sheet.getByLabel('Pounds').fill('2');
  await sheet.getByLabel('Harvest weight (oz)').fill('4');
  await sheet.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.locator('.today-entry')).toContainText('2 lb 4 oz');
  await expect(page.locator('.today-entry')).toContainText('Cherokee Purple');
  await page.clock.setFixedTime(new Date('2026-09-01T15:00:00Z'));
  await page.reload();
  await expect(page.getByText('No harvest windows open today.')).toBeVisible();
});
