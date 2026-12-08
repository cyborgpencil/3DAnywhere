import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

test.describe('Move gizmo visibility in Sketch and Part modes (B4)', () => {
  test('renders move-gizmo-layer immediately on Move / G in Sketch 2D and Part mode', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered on desktop and inner-screen.');
    test.setTimeout(240_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Sketch mode: draw rect, trigger Move via right rail -> 2D Sketch gizmo visible and draggable.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 20, dy: 20 });
    await driver.tap({ dx: 140, dy: 120 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('rail-select').click();

    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
    await expect(page.getByTestId('move-gizmo-axis-x')).toBeVisible();
    await expect(page.getByTestId('move-gizmo-axis-y')).toBeVisible();

    // Drag X handle by 40 px -> move-x readout updates cleanly.
    const xHandle = await page.getByTestId('move-gizmo-axis-x').boundingBox();
    if (!xHandle) throw new Error('move-gizmo-axis-x box missing');
    const sx = xHandle.x + xHandle.width / 2;
    const sy = xHandle.y + xHandle.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 40, sy, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByTestId('move-x')).not.toHaveText('0.00 mm');
    await page.getByTestId('move-cancel').click();
    await expect(page.getByTestId('move-gizmo-layer')).toHaveCount(0);

    // Part mode: extrude box, select via Outliner / canvas, trigger Move on first click -> 3D gizmo visible.
    await harness.startKernel();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: 480_000,
    });
    await page.getByTestId('rail-part-extrude').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    const canvas = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvas) throw new Error('world-view-canvas box missing');
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await expect(page.getByTestId('move-gizmo-layer')).toBeVisible();
  });
});
