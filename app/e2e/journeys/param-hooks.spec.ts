import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.HOOK_SHOT_DIR ?? '';

function hooksEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramHooks', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function saveHookShot(page: Page, name: string): Promise<void> {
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

test.describe('Parametric Hook Phase 1A journey', () => {
  test('desktop: hidden by default behind paramHooks flag, generates asymmetric S-hook & J-hook when enabled', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: default URL hides Parametric Hook card behind paramHooks: false
    await gotoApp(page);
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-hook')).toHaveCount(0);

    // Enabled via ?flag-paramHooks=1
    await gotoApp(page, hooksEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-hook')).toHaveCount(1);

    await page.getByTestId('param-addon-def-hook').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-preset-s-hook')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-j-hook')).toBeVisible();

    // Test switching to J-Hook preset then customizing asymmetric S-Hook values
    await page.getByTestId('param-addon-preset-j-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('J-style');
    await page.getByTestId('param-addon-preset-s-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('S-style');

    await page.getByTestId('param-addon-field-endARadius').fill('16');
    await page.getByTestId('param-addon-field-endBRadius').fill('9');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await saveHookShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates Parametric Hook crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, hooksEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-hook').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await saveHookShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
