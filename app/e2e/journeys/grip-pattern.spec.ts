import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.GRIP_SHOT_DIR ?? '';

function gripEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramRuggedJar', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function saveGripShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectOkShapes(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(count);
}

test.use({ actionTimeout: 15_000 });

test.describe('Rugged Jar Phase 1A — Grip Pattern Infrastructure journey', () => {
  test('desktop: hidden behind paramRuggedJar flag by default, live ghost updates across patterns, builds watertight diamond knurl', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: opt-out URL hides Grip Pattern Cylinder (paramRuggedJar default-ON since Q-269)
    await gotoApp(
      page,
      gripEnabledEntryPath().replace('flag-paramRuggedJar=1', 'flag-paramRuggedJar=0'),
    );
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-grip-cylinder')).toHaveCount(0);

    // Enable via ?flag-paramRuggedJar=1
    await gotoApp(page, gripEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-card-grip-cylinder')).toHaveCount(1);

    await page.getByTestId('param-addon-def-grip-cylinder').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    await expect(panel).toHaveAttribute('data-ghost-fingerprint', /^a\d+/);
    const fpDiamond = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpDiamond).toBeTruthy();

    await page.getByTestId('param-addon-field-gripPattern').selectOption('ridges');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpDiamond);
    const fpRidges = await panel.getAttribute('data-ghost-fingerprint');

    await page.getByTestId('param-addon-field-gripPattern').selectOption('dots');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpRidges);

    await page.getByTestId('param-addon-preset-small-56-diamond').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Diamond knurl');
    await page.getByTestId('param-addon-field-gripHelixDeg').fill('25');
    await expect(page.getByTestId('param-addon-summary')).toContainText('helix 25');

    await page.getByTestId('param-addon-preset-small-56-diamond').click();
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await saveGripShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates Grip Pattern Cylinder crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, gripEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-grip-cylinder').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-preset-small-56-diamond').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Diamond knurl');

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await saveGripShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
