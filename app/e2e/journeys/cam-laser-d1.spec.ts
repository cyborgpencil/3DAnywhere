import { expect, test } from '@playwright/test';
import { gotoApp } from '../drivers';

test.describe('Q-089 xTool D1 Pro CAM Laser Mode', () => {
  test('generates laser toolpath, simulates burn from G-code, enforces safety & exports tmp.gcode on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop flow covers 1280x720 Laser tabs');

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

    await page.getByTestId('rail-cam-laser').click();
    await expect(page.getByTestId('cam-laser-panel')).toBeVisible();
    await expect(page.getByTestId('cam-laser-machine')).toHaveValue('xtool-d1-pro');

    await page.getByTestId('cam-laser-generate-btn').click();
    await expect(page.getByTestId('cam-laser-gen-summary')).toContainText('Holes first', {
      timeout: 25_000,
    });

    await page.getByTestId('cam-laser-tab-simulate').click();
    await expect(page.getByTestId('cam-laser-burn-canvas')).toBeVisible();
    await expect(page.getByTestId('cam-laser-sim-stats')).toContainText('Burn ', {
      timeout: 25_000,
    });
    await page.getByTestId('cam-laser-sim-btn').click();
    await expect(page.getByTestId('cam-laser-sim-stats')).toContainText('Peak 85%');

    await page.getByTestId('cam-laser-tab-connect').click();
    await expect(page.getByTestId('cam-laser-connect-panel')).toBeVisible();
    await expect(page.getByTestId('cam-laser-direct-gated-note')).toBeVisible();
    await expect(page.getByTestId('cam-laser-wifi-upload-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-laser-usb-send-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-laser-download-tmp-btn')).toBeEnabled();

    await page.getByTestId('cam-laser-hold-btn').click();
    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('ok:PAUSING');
    await page.getByTestId('cam-laser-stop-btn').click();
    await expect(page.getByTestId('cam-laser-status-banner')).toContainText('WORK_STOPPED');
  });

  test('keeps Laser panel clear of inner-screen crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Inner-screen check validates 752x835 touch layout',
    );

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

    await page.getByTestId('rail-cam-laser').click();
    const panel = page.getByTestId('cam-laser-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(376);

    const btnBox = await page.getByTestId('cam-laser-generate-btn').boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
