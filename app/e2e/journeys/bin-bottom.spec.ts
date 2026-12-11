import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.BIN_BOTTOM_SHOT_DIR ?? '';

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

async function waitForSingleBody(
  harness: HarnessClient,
  previousVolumeMm3?: number,
): Promise<{ readonly faceCount: number; readonly volumeMm3: number }> {
  let result = { faceCount: -1, volumeMm3: -1 };
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status === 'ok' && model.shapes.length === 1) {
          const shape = model.shapes[0];
          if (
            shape &&
            shape.faceCount > 0 &&
            shape.volumeMm3 > 0 &&
            (previousVolumeMm3 === undefined || Math.abs(shape.volumeMm3 - previousVolumeMm3) > 1)
          ) {
            result = { faceCount: shape.faceCount, volumeMm3: shape.volumeMm3 };
            return result.faceCount;
          }
        }
        return -1;
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);
  return result;
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Organizer Bin Flat & Rounded Bottoms', () => {
  test('desktop: builds Flat bin, regenerates in place to Rounded Scoop and Deep Rounded in real OCCT, and keeps Lay flat ON', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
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

    await page.getByTestId('param-addon-def-organizer-bin').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-field-bottomStyle')).toHaveValue('flat');
    await expect(page.getByTestId('param-addon-field-bottomRadius')).toBeDisabled();

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    const flatBody = await waitForSingleBody(harness);
    await saveShot(page, 'app-01-desktop-flat.png');

    // Edit in place -> 3x2 Rounded Scoop
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-preset-scoop-3x2').click();
    await expect(page.getByTestId('param-addon-field-bottomStyle')).toHaveValue('rounded');
    await expect(page.getByTestId('param-addon-field-bottomRadius')).toBeEnabled();
    await expect(page.getByTestId('param-addon-summary')).toContainText('outer R 3 mm');
    await page.getByTestId('param-addon-generate').click();
    const scoopBody = await waitForSingleBody(harness, flatBody.volumeMm3);
    expect(scoopBody.faceCount).toBeGreaterThan(flatBody.faceCount);
    await saveShot(page, 'app-02-desktop-rounded-scoop.png');

    // Edit in place -> 2x2 Deep Rounded
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-preset-deep-rounded-2x2').click();
    await page.getByTestId('param-addon-generate').click();
    const deepBody = await waitForSingleBody(harness, scoopBody.volumeMm3);
    expect(deepBody.faceCount).toBeGreaterThan(flatBody.faceCount);
    await saveShot(page, 'app-03-desktop-deep-rounded.png');

    // Lay flat ON by default in Files export
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: Organizer Bin Bottom Profile panel stays crease-safe with 44 px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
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

    await page.getByTestId('param-addon-def-organizer-bin').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-preset-scoop-3x2').click();
    const presetBox = await page.getByTestId('param-addon-preset-scoop-3x2').boundingBox();
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    expect(presetBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(genBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-04-inner-screen.png');

    await page.getByTestId('param-addon-generate').click();
    const roundedBody = await waitForSingleBody(harness);
    expect(roundedBody.faceCount).toBeGreaterThan(36);
    expect(errors).toEqual([]);
  });
});
