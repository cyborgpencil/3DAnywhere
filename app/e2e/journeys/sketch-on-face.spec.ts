import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, type HarnessClient } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectTopZ(harness: HarnessClient, minTopZ: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
        if (shapes.length === 0) return false;
        const maxZ = Math.max(...shapes.map((s) => s.boundingBoxMm.max.z));
        return maxZ >= minTopZ;
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

test.describe('Sketch on selected face journey', () => {
  test('extrude a box, pick top face, press S, draw rectangle, and extrude from it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(540_000);

    await page.goto('/');
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // Draw a base rectangle in Sketch 1.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -60, dy: 40 });
    await driver.tap({ dx: 60, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();

    // Extrude it 10 mm into Extrude 1.
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expectTopZ(harness, 9.5);

    // Fit and look straight down from Top so canvas center hits the top planar face.
    await page.getByTestId('view-cube-face-top').click();
    await settledCamera(() => harness.readHarnessState());
    await page.getByTestId('view-cube-fit').click();
    await settledCamera(() => harness.readHarnessState());

    // Turn on Face selection filter and click center of top face.
    const faceFilter = page.getByTestId('select-filter-face');
    if (await faceFilter.isVisible()) await faceFilter.click();
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2;
    await page.mouse.click(cx, cy);

    // Check Selected face row in New sketch picker and right-click context menu.
    await page.mouse.click(cx, cy, { button: 'right' });
    await expect(page.getByTestId('canvas-ctx-sketch-on-face')).toBeEnabled();
    await page.keyboard.press('Escape');

    await page.keyboard.press('s');
    await expect(page.getByTestId('sketch-plane-strip')).toContainText('Extrude 1');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

    // Draw a second rectangle on the top face and extrude another 10 mm.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -24, dy: 16 });
    await driver.tap({ dx: 24, dy: -16 });
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expectTopZ(harness, 19.5);
  });
});
