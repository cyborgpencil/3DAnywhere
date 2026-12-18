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

test.describe('CAM Mode v3: CAM-3D-B, CAM-4AXIS & CAM-PROBE-SEND', () => {
  test.use({ actionTimeout: 15_000 });

  test('runs Waterline/Scallop/Steep-Shallow, 4-Axis Wrap G93 + Cyl Sim, and Probe Macros on desktop', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Desktop CAM v3 workflow runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    await seedSketchRectAndEnterCam(page, testInfo);

    // 1. CAM-3D-B: Steep/Shallow + Scallop + Pencil Finishing.
    await page.getByTestId('rail-cam-finishing').click();
    await expect(ctxOrPage(page).getByTestId('cam-finishing-panel')).toBeVisible();
    await page.getByTestId('cam-finish-steep-shallow').click();
    await expect(page.getByTestId('cam-finish-steep-deg')).toHaveValue('45');
    await expect(page.getByTestId('cam-finish-cusp')).toHaveValue('0.015');
    await page.getByTestId('cam-generate-btn').click();
    await expect(page.getByTestId('cam-status-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-finish-pencil').click();
    await page.getByTestId('cam-finishing-close').click();

    // 2. CAM-4AXIS: Square blank + Wrap G93 Rough then Finish + Cylindrical Sim.
    await page.getByTestId('rail-cam-rotary').click();
    await expect(page.getByTestId('cam-4axis-panel')).toBeVisible();
    await page.getByTestId('cam-4axis-mode-wrap').click();
    await page.getByTestId('cam-4axis-square-stock').check();
    await page.getByTestId('cam-4axis-pass-rough').click();
    await page.getByTestId('cam-4axis-tool').selectOption('tool-flat-3175');
    await page.getByTestId('cam-4axis-stepover').fill('6');
    await page.getByTestId('cam-4axis-stepdown').fill('3');
    await page.getByTestId('cam-4axis-generate-btn').click();
    await expect(page.getByTestId('cam-4axis-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-4axis-pass-finish').click();
    await page.getByTestId('cam-4axis-tool').selectOption('tool-vbit-30-02');
    await page.getByTestId('cam-4axis-stepover').fill('4');
    await page.getByTestId('cam-4axis-generate-btn').click();
    await expect(page.getByTestId('cam-4axis-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-4axis-sim-btn').click();
    await expect(page.getByTestId('cam-4axis-sim-stats')).toContainText('Removed:', {
      timeout: 25_000,
    });

    // 2b. Cylinder simulation plays slowly with the shared speed control (Q-279).
    await page.getByTestId('cam-4axis-speed-0.1').click();
    await expect(page.getByTestId('cam-4axis-speed-hint')).toContainText('about 50 s');
    await page.getByTestId('cam-4axis-play').click();
    await expect(page.getByTestId('cam-4axis-play')).toHaveText('Pause');
    await page.waitForTimeout(2000);
    const panelText = (await page.getByTestId('cam-4axis-panel').textContent()) ?? '';
    const pct = Number(/Progress \((\d+)%\)/.exec(panelText)?.[1] ?? '100');
    expect(pct).toBeLessThan(25);
    await page.getByTestId('cam-4axis-play').click();
    await expect(page.getByTestId('cam-4axis-play')).toHaveText('Play');
    await page.getByTestId('cam-4axis-close').click();

    // 3. CAM-PROBE-SEND: Probing macro emit + direct USB Send disabled by default.
    await page.getByTestId('rail-cam-post').click();
    await expect(page.getByTestId('cam-post-panel')).toBeVisible();
    await page.getByTestId('cam-post-tab-probe').click();
    await expect(page.getByTestId('cam-probe-panel')).toBeVisible();
    await expect(page.getByTestId('cam-probe-fallback-badge')).toBeVisible();
    await expect(page.getByTestId('cam-probe-send-usb-btn')).toBeDisabled();
    await page.getByTestId('cam-probe-emit-btn').click();
    await expect(page.getByTestId('cam-probe-preview')).toContainText('M495');
    await page.getByTestId('cam-probe-close').click();
  });

  test('keeps CAM v3 4-Axis & Probe panels clear of inner-screen crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen layout verification runs on inner-screen-touch project');
    }
    test.setTimeout(90_000);
    await seedSketchRectAndEnterCam(page, testInfo);

    await page.getByTestId('rail-cam-rotary').click();
    await expect(page.getByTestId('cam-4axis-pass-rough')).toBeVisible();
    await expect(page.getByTestId('cam-4axis-square-stock')).toBeVisible();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-4axis-panel'),
      page.getByTestId('cam-4axis-generate-btn'),
    );
    await page.getByTestId('cam-4axis-generate-btn').click();
    await expect(page.getByTestId('cam-4axis-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-4axis-close').click();

    await page.getByTestId('rail-cam-post').click();
    await page.getByTestId('cam-post-tab-probe').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-probe-panel'),
      page.getByTestId('cam-probe-emit-btn'),
    );
  });
});

function ctxOrPage(p: Page): Page {
  return p;
}
