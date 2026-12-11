import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.ENCLOSURE_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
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

test.describe('Parametric Enclosure Generator', () => {
  test('desktop: configures Parametric Enclosure, verifies Cut List/BOM/Rules, generates 3D cabinet + base in OCCT', async ({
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

    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('enclosure-outputs-panel')).toBeVisible();
    await expect(page.getByTestId('enclosure-validation-panel')).toContainText('Door swing');

    await saveShot(page, 'app-01-enclosure-dialog.png');

    await page.getByTestId('enclosure-tab-cutlist').click();
    await expect(page.getByTestId('enclosure-cutlist-table')).toContainText('Left Side');
    await page.getByTestId('enclosure-tab-bom').click();
    await expect(page.getByTestId('enclosure-bom-panel')).toContainText('Confirmat');
    await saveShot(page, 'app-03-enclosure-cutlist-bom.png');

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await waitForMinBodies(harness, 9);
    await page.getByTestId('view-cube-fit').click();
    await page.waitForTimeout(250);
    await saveShot(page, 'app-02-enclosure-generated.png');

    // Verify collapsed Option A timeline chip and Lay flat default ON
    await expect(page.getByTestId('bottom-timeline-track')).toContainText('Enclosure');
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    // Verify Cabinet + Drawer Base preset rebuilds cleanly
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-preset-printer-with-base').click();
    await page.getByTestId('param-addon-generate').click();
    await waitForMinBodies(harness, 16);

    expect(errors).toEqual([]);
  });

  test('inner-screen: Parametric Enclosure dialog stays crease-safe with >= 44 px touch targets', async ({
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
    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    const tabBox = await page.getByTestId('enclosure-tab-cutlist').boundingBox();
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    expect(tabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(genBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await saveShot(page, 'app-04-enclosure-inner.png');

    await page.getByTestId('param-addon-generate').click();
    await waitForMinBodies(harness, 9);
    expect(errors).toEqual([]);
  });
});
