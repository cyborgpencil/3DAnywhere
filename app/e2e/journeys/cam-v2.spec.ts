import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const FOLD_SAFE_RIGHT_PX = 368.5;

async function seedSketchRectAndEnterCam(
  page: Page,
  testInfo: Parameters<typeof createInputDriver>[1],
) {
  await gotoApp(page, '/?3da-test=1');
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -40, dy: 40 });
  await driver.tap({ dx: 40, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.keyboard.press('Alt+6');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
}

async function assertCreaseClearAndTouchSize(panel: Locator, primaryBtn: Locator): Promise<void> {
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x + box.width).toBeLessThanOrEqual(FOLD_SAFE_RIGHT_PX);
  }
  const btnBox = await primaryBtn.boundingBox();
  expect(btnBox).not.toBeNull();
  if (btnBox) {
    expect(btnBox.height).toBeGreaterThanOrEqual(44);
  }
}

test.describe('CAM Mode v2: Heightmap Sim, BVH 3D Relief & 2.5D Adaptive/Rest/Chamfer', () => {
  test.use({ actionTimeout: 15_000 });

  test('runs Adaptive/Rest/Chamfer 2.5D, 3D Relief, and Stock Sim + Sim .nc on desktop', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Desktop CAM v2 workflow runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    await seedSketchRectAndEnterCam(page, testInfo);

    // 1. 2.5D Adaptive (default 12% load), Rest (prior tool diameter), and Chamfer (width + clearance).
    await page.getByTestId('rail-cam-ops25d').click();
    await expect(page.getByTestId('cam-25d-panel')).toBeVisible();

    await page.getByTestId('cam-25d-kind-adaptive-2d').click();
    await expect(page.getByTestId('cam-25d-optimal-load')).toHaveValue('12');
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });

    await page.getByTestId('cam-25d-kind-rest-2d').click();
    await page.getByTestId('cam-25d-rest-prior-dia').fill('8');
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });

    await page.getByTestId('cam-25d-kind-chamfer-2d').click();
    await expect(page.getByTestId('cam-25d-chamfer-width')).toBeVisible();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });

    await page.getByTestId('cam-25d-kind-pcb-isolation').click();
    await expect(page.getByTestId('cam-25d-pcb-trace-w')).toBeVisible();
    await expect(page.getByTestId('cam-25d-pcb-passes')).toBeVisible();
    await expect(page.getByTestId('cam-25d-sketch')).toBeVisible();
    await page.getByTestId('cam-25d-tabs').check();
    await expect(page.getByTestId('cam-25d-tab-width')).toBeVisible();
    await page.getByTestId('cam-25d-tabs').uncheck();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-25d-close').click();

    // 2. 3D Relief & Z-level roughing panel controls.
    await page.getByTestId('rail-cam-roughing').click();
    await expect(page.getByTestId('cam-roughing-panel')).toBeVisible();
    await expect(page.getByTestId('cam-rough-strategy')).toHaveValue('z-level');
    await page.getByTestId('cam-rough-relief').click();
    await page.getByTestId('cam-rough-max-depth').fill('4');
    await page.getByTestId('cam-rough-generate-btn').click();
    await expect(page.getByTestId('cam-rough-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-rough-close').click();

    // 3. Stock Simulation + Simulate exported .nc button + Grid stats.
    await page.getByTestId('rail-cam-simulate').click();
    await expect(page.getByTestId('cam-sim-panel')).toBeVisible();
    await page.getByTestId('cam-sim-run-btn').click();
    await expect(page.getByTestId('cam-sim-stats')).toContainText('Grid:', { timeout: 25_000 });
    await page.getByTestId('cam-sim-nc-btn').click();
    await expect(page.getByTestId('cam-sim-stats')).toContainText('Removed:', { timeout: 25_000 });
    await page.getByTestId('cam-sim-close').click();

    // 4. Open Post panel and confirm Linter PASS + .nc preview stays clean.
    await page.getByTestId('rail-cam-post').click();
    await expect(page.getByTestId('cam-post-panel')).toBeVisible();
    await expect(page.getByTestId('cam-post-linter-badge')).toContainText('Linter PASS');
    await page.getByTestId('cam-post-close').click();
  });

  test('docks CAM v2 2.5D & Simulation cards clear of inner-screen crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen layout verification runs on inner-screen-touch project');
    }
    test.setTimeout(90_000);
    await seedSketchRectAndEnterCam(page, testInfo);

    await page.getByTestId('rail-cam-ops25d').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-25d-panel'),
      page.getByTestId('cam-25d-generate'),
    );
    await page.getByTestId('cam-25d-kind-adaptive-2d').click();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-25d-kind-pcb-isolation').click();
    await expect(page.getByTestId('cam-25d-pcb-trace-w')).toBeVisible();
    await page.getByTestId('cam-25d-close').click();

    await page.getByTestId('rail-cam-simulate').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-sim-panel'),
      page.getByTestId('cam-sim-run-btn'),
    );
  });
});
