import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const WIN_SHOT_DIR = process.env.BOX_WIN_SHOT_DIR ?? '';
const SEAL_SHOT_DIR = process.env.BOX_SEAL_SHOT_DIR ?? '';

async function saveShot(page: Page, dir: string, name: string): Promise<void> {
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function waitForMinBodies(harness: HarnessClient, minBodies: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status === 'ok' && model.shapes.length >= minBodies) {
          return model.shapes.every((s) => s.faceCount > 0 && s.volumeMm3 > 0)
            ? model.shapes.length
            : -1;
        }
        return -1;
      },
      { timeout: 120_000 },
    )
    .toBeGreaterThanOrEqual(minBodies);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Box Window Inserts & Seal Settings', () => {
  test('desktop: builds Rugged Box Window + O-Ring and Case with Inserts Window + Gasket in real OCCT with Lay flat ON', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(360_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();

    await page.getByTestId('param-addon-def-rugged-box').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-field-windowEnabled')).not.toBeChecked();
    await expect(page.getByTestId('param-addon-field-sealProfile')).toHaveValue('none');

    await page.getByTestId('param-addon-preset-window-oring').click();
    await expect(page.getByTestId('param-addon-field-windowEnabled')).toBeChecked();
    await expect(page.getByTestId('param-addon-field-sealProfile')).toHaveValue('oring');

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await waitForMinBodies(harness, 18);
    await page.getByTestId('view-cube-fit').click();
    await page.waitForTimeout(250);
    await saveShot(page, WIN_SHOT_DIR, 'app-01-rugged-window.png');
    await saveShot(page, SEAL_SHOT_DIR, 'app-01-rugged-seal.png');

    // Fresh document for Case with Inserts + Window + Gasket
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-case-with-inserts').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-preset-window-gasket').click();
    await expect(page.getByTestId('param-addon-field-windowEnabled')).toBeChecked();
    await expect(page.getByTestId('param-addon-field-sealProfile')).toHaveValue('flat-gasket');
    await page.getByTestId('param-addon-generate').click();
    await waitForMinBodies(harness, 5);
    await page.getByTestId('view-cube-fit').click();
    await page.waitForTimeout(250);
    await saveShot(page, WIN_SHOT_DIR, 'app-02-case-window.png');
    await saveShot(page, SEAL_SHOT_DIR, 'app-02-case-seal.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: Rugged Box Window & Seal controls stay crease-safe with 44 px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-rugged-box').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-preset-window-oring').click();
    const sealRow = page.getByTestId('param-addon-field-sealProfile').locator('..');
    await sealRow.scrollIntoViewIfNeeded();
    const sealBox = await sealRow.boundingBox();
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    expect(sealBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(genBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await saveShot(page, WIN_SHOT_DIR, 'app-03-inner-window.png');
    await saveShot(page, SEAL_SHOT_DIR, 'app-03-inner-seal.png');

    await page.getByTestId('param-addon-generate').click();
    await waitForMinBodies(harness, 18);
    expect(errors).toEqual([]);
  });
});
