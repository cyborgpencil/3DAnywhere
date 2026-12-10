import { expect, test } from '@playwright/test';
import { gotoApp } from '../drivers';

test.describe('Q-090 Carvera Air Controller (CAM v4)', () => {
  test('opens Air Ctrl panel, switches tabs, tracks Hold/Stop/Unlock, and keeps direct send gated OFF on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse',
      'Desktop flow covers 1280x720 Carvera Air tabs',
    );

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

    await page.getByTestId('rail-cam-controller').click();
    await expect(page.getByTestId('cam-v4-controller-panel')).toBeVisible();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Idle · CA1 · G54');
    await expect(page.getByTestId('cam-v4-direct-gated-note')).toBeVisible();

    await expect(page.getByTestId('cam-v4-upload-btn')).toBeDisabled();
    await expect(page.getByTestId('cam-v4-play-btn')).toBeDisabled();
    await page.getByTestId('cam-v4-presence-chk').check();
    await expect(page.getByTestId('cam-v4-play-btn')).toBeDisabled();

    await page.getByTestId('cam-v4-hold-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Hold');
    await page.getByTestId('cam-v4-stop-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Alarm');
    await page.getByTestId('cam-v4-unlock-btn').click();
    await expect(page.getByTestId('cam-v4-status-dro')).toContainText('Idle');

    await page.getByTestId('cam-v4-tab-jog').click();
    await expect(page.getByTestId('cam-v4-jog-tab')).toBeVisible();
    await expect(page.getByTestId('cam-v4-spindle-rpm')).toHaveValue('12000');
    await expect(page.getByTestId('cam-v4-jog-y-plus')).toBeDisabled();
    await expect(page.getByTestId('cam-v4-m6-btn')).toBeDisabled();

    await page.getByTestId('cam-v4-tab-probe').click();
    await expect(page.getByTestId('cam-v4-probe-tab')).toBeVisible();
    await expect(page.getByTestId('cam-v4-probe-cycle')).toHaveValue('autolevel');
    await expect(page.getByTestId('cam-v4-run-probe-btn')).toBeDisabled();
  });

  test('keeps Air Ctrl panel clear of inner-screen crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'inner-screen-touch',
      'Inner-screen check validates 752x835 touch layout',
    );

    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

    await page.getByTestId('rail-cam-controller').click();
    const panel = page.getByTestId('cam-v4-controller-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(376);

    const holdBtnBox = await page.getByTestId('cam-v4-hold-btn').boundingBox();
    expect(holdBtnBox).not.toBeNull();
    expect(holdBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
