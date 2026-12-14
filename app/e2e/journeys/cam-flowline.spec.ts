import * as fs from 'node:fs';
import * as path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const FOLD_SAFE_RIGHT_PX = 368.5;

function shotPath(fileName: string): string | null {
  const dir = process.env.CAM_FLOWLINE_SHOTS_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, fileName);
}

async function seedSolidAndEnterCam(
  page: Page,
  testInfo: Parameters<typeof createInputDriver>[1],
  url: string,
): Promise<void> {
  await gotoApp(page, url);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -40, dy: 40 });
  await driver.tap({ dx: 40, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: KERNEL_WAIT_MS });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });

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

test.describe('CAM Flowline (Morph) Finishing', () => {
  test.use({ actionTimeout: 15_000 });

  test('shows Flowline finishing by default and honors flag-camFlowline=0 opt-out', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Default flag check runs on desktop-mouse project');
    }
    await gotoApp(page, '/?3da-test=1&flag-camFlowline=0');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await page.getByTestId('rail-cam-finishing').click();
    await expect(page.getByTestId('cam-finishing-panel')).toBeVisible();
    await expect(page.getByTestId('cam-finish-flowline')).toHaveCount(0);
  });

  test('picks face set & guides, toggles Along/Across and Climb/Conv, and generates Carvera Air .nc on desktop', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Desktop Flowline workflow runs on desktop-mouse project');
    }
    test.setTimeout(150_000);
    await seedSolidAndEnterCam(page, testInfo, '/?3da-test=1');

    await page.getByTestId('rail-cam-finishing').click();
    await expect(page.getByTestId('cam-finishing-panel')).toBeVisible();
    await expect(page.getByTestId('cam-finish-flowline')).toBeVisible();
    await page.getByTestId('cam-finish-flowline').click();

    await expect(page.getByTestId('cam-flowline-pick-faces')).toBeVisible();
    await expect(page.getByTestId('cam-flowline-pick-guide-a')).toBeVisible();
    await expect(page.getByTestId('cam-flowline-pick-guide-b')).toBeVisible();
    await expect(page.getByTestId('cam-flowline-face-summary')).toHaveText('All faces');

    await page.getByTestId('cam-flowline-pick-faces').click();
    await expect(page.getByTestId('cam-flowline-pick-faces')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const faceOptions = page.locator('[data-testid="cam-flowline-face-select"] option');
    expect(await faceOptions.count()).toBeGreaterThan(1);
    const firstFaceVal = await faceOptions.nth(1).getAttribute('value');
    expect(firstFaceVal).toBeTruthy();
    if (firstFaceVal) {
      await page.getByTestId('cam-flowline-face-select').selectOption(firstFaceVal);
    }
    await expect(page.getByTestId('cam-flowline-face-summary')).toHaveText('1 face');

    const guideOptions = page.locator('[data-testid="cam-flowline-guide-a-select"] option');
    expect(await guideOptions.count()).toBeGreaterThanOrEqual(2);
    const guideASel = page.getByTestId('cam-flowline-guide-a-select');
    const guideBSel = page.getByTestId('cam-flowline-guide-b-select');
    const defaultGuideA = await guideASel.inputValue();
    const defaultGuideB = await guideBSel.inputValue();
    expect(defaultGuideA).not.toBe('');
    expect(defaultGuideB).not.toBe('');
    expect(defaultGuideA).not.toBe(defaultGuideB);

    // Selecting the same edge for Guide 1 and Guide 2 shows warning and disables Generate.
    await guideBSel.selectOption(defaultGuideA);
    await expect(page.getByTestId('cam-flowline-warning')).toContainText('different edges');
    await expect(page.getByTestId('cam-generate-btn')).toBeDisabled();
    await guideBSel.selectOption(defaultGuideB);
    await expect(page.getByTestId('cam-flowline-warning')).toHaveCount(0);
    await expect(page.getByTestId('cam-generate-btn')).toBeEnabled();

    await page.getByTestId('cam-flowline-pick-guide-a').click();

    const pickShot = shotPath('app-01-desktop-pick.png');
    if (pickShot) await page.screenshot({ path: pickShot });

    await page.getByTestId('cam-flowline-dir-across').click();
    await page.getByTestId('cam-flowline-cut-conv').click();
    await page.getByTestId('cam-flowline-dir-along').click();
    await page.getByTestId('cam-flowline-cut-climb').click();

    await page.getByTestId('cam-generate-btn').click();
    await expect(page.getByTestId('cam-status-summary')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('cam-nc-preview')).toContainText('3D Flowline Finishing');
    await expect(page.getByTestId('cam-nc-preview')).toContainText('G1');

    const previewShot = shotPath('app-02-desktop-preview.png');
    if (previewShot) await page.screenshot({ path: previewShot });
  });

  test('keeps Flowline panel crease-clear with >=44px touch targets on inner screen', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen Flowline layout runs on inner-screen-touch project');
    }
    test.setTimeout(150_000);
    await seedSolidAndEnterCam(page, testInfo, '/?3da-test=1');

    await page.getByTestId('rail-cam-finishing').click();
    await expect(page.getByTestId('cam-finish-flowline')).toBeVisible();
    await page.getByTestId('cam-finish-flowline').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-finishing-panel'),
      page.getByTestId('cam-generate-btn'),
    );

    await page.getByTestId('cam-generate-btn').click();
    await expect(page.getByTestId('cam-status-summary')).toBeVisible({ timeout: 30_000 });

    const innerShot = shotPath('app-03-inner-screen.png');
    if (innerShot) await page.screenshot({ path: innerShot });
  });
});
