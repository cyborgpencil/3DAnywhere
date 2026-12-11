import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.BOLT_THREADS_SHOT_DIR ?? '';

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

async function readOkShapes(
  harness: HarnessClient,
): Promise<readonly { readonly faceCount: number; readonly volumeMm3: number }[] | null> {
  const model = (await harness.readHarnessState()).model;
  return model?.status === 'ok' ? model.shapes : null;
}

test.use({ actionTimeout: 15_000 });

test.describe('Nuts and Bolts threads and chamfers journey', () => {
  test('desktop: toggles modeled threads and custom/disabled chamfers with real OCCT kernel', async ({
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
    await page.getByTestId('part-more-bolt-tool').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();

    await expect(page.getByTestId('param-addon-field-modelThreads')).not.toBeChecked();
    await expect(page.getByTestId('param-addon-field-enableChamfer')).toBeChecked();
    await expect(page.getByTestId('param-addon-field-chamferMode')).toHaveValue('standard');
    await expect(page.getByTestId('param-addon-field-chamferSizeMm')).toBeDisabled();
    await expect(page.getByTestId('param-addon-field-chamferAngleDeg')).toBeDisabled();

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect
      .poll(async () => (await readOkShapes(harness))?.length ?? -1, { timeout: 60_000 })
      .toBe(2);
    const plainShapes = await readOkShapes(harness);
    expect(plainShapes).toHaveLength(2);
    const plainBoltVol = plainShapes?.[0]?.volumeMm3 ?? 0;
    const plainBoltFaces = plainShapes?.[0]?.faceCount ?? 0;

    // Edit in place -> switch to M6x25 Threaded + 30° preset
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();

    await page.getByTestId('param-addon-preset-m6-threaded-custom').click();
    await expect(page.getByTestId('param-addon-field-modelThreads')).toBeChecked();
    await expect(page.getByTestId('param-addon-field-enableChamfer')).toBeChecked();
    await expect(page.getByTestId('param-addon-field-chamferMode')).toHaveValue('custom');
    await expect(page.getByTestId('param-addon-field-chamferSizeMm')).toBeEnabled();
    await expect(page.getByTestId('param-addon-field-chamferSizeMm')).toHaveValue('1.2');
    await expect(page.getByTestId('param-addon-field-chamferAngleDeg')).toHaveValue('30');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Modeled threads');
    await saveShot(page, 'app-01-panel-threads-chamfer.png');

    await page.getByTestId('param-addon-generate').click();
    await expect
      .poll(
        async () => {
          const s = await readOkShapes(harness);
          return s?.length === 2 ? (s[0]?.faceCount ?? 0) : -1;
        },
        { timeout: 60_000 },
      )
      .toBeGreaterThan(plainBoltFaces);
    const threadedShapes = await readOkShapes(harness);
    expect(threadedShapes?.[0]?.volumeMm3 ?? Infinity).toBeLessThan(plainBoltVol);
    await saveShot(page, 'app-02-threaded-bolt-nut.png');

    // Edit in place -> turn both Modeled threads and Chamfers OFF
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();

    await page.getByTestId('param-addon-field-modelThreads').uncheck();
    await page.getByTestId('param-addon-field-enableChamfer').uncheck();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Chamfer Off');
    await page.getByTestId('param-addon-generate').click();

    await expect
      .poll(
        async () => {
          const s = await readOkShapes(harness);
          return s?.length === 2 ? (s[0]?.volumeMm3 ?? 0) : -1;
        },
        { timeout: 60_000 },
      )
      .toBeGreaterThan(plainBoltVol);
    await saveShot(page, 'app-03-plain-no-chamfer.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: keeps threads & chamfers controls crease-safe and builds with >= 44px targets', async ({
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
    await page.getByTestId('part-more-bolt-tool').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    const presetBtn = page.getByTestId('param-addon-preset-m6-threaded-custom');
    await presetBtn.click();
    const presetBox = await presetBtn.boundingBox();
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    if (presetBox) expect(presetBox.height).toBeGreaterThanOrEqual(44);
    if (genBox) expect(genBox.height).toBeGreaterThanOrEqual(44);

    await saveShot(page, 'app-04-inner-threads-chamfer.png');
    await page.getByTestId('param-addon-generate').click();
    await expect
      .poll(async () => (await readOkShapes(harness))?.length ?? -1, { timeout: 60_000 })
      .toBe(2);
    expect(errors).toEqual([]);
  });
});
