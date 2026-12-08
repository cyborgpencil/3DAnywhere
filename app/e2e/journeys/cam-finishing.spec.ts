import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

test.describe('CAM Mode: Setup, Tool Library & 3D Finishing (C18)', () => {
  test.use({ actionTimeout: 12_000 });

  test('extrudes a solid, enters CAM Mode (dropdown + Alt+6), computes 3D finishing toolpath, and produces Carvera Air .nc G-code', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'CAM desktop workflow runs on desktop-mouse project');
    }
    test.setTimeout(150_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // Seed a 20x20x10 solid in Part mode.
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
    await waitForKernel(page);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
      timeout: 60_000,
    });

    // Switch into CAM Mode via Mode Dropdown.
    await page.getByTestId('mode-dropdown').click();
    await expect(page.getByTestId('mode-cam')).toBeVisible();
    await page.getByTestId('mode-cam').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await expect(page.getByTestId('rail-cam-setup')).toBeVisible();
    await expect(page.getByTestId('rail-cam-tools')).toBeVisible();
    await expect(page.getByTestId('rail-cam-finishing')).toBeVisible();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-cam-stock', 'true');

    // Configure Stock & WCS Setup.
    await page.getByTestId('rail-cam-setup').click();
    await expect(page.getByTestId('cam-setup-panel')).toBeVisible();
    await expect(page.getByTestId('cam-setup-stock-size')).toContainText('G54');
    await page.getByTestId('cam-setup-apply').click();
    await expect(page.getByTestId('cam-setup-panel')).toHaveCount(0);

    // Pick cutter in Tool Library.
    await page.getByTestId('rail-cam-tools').click();
    await expect(page.getByTestId('cam-tools-panel')).toBeVisible();
    await page.getByTestId('cam-tool-item-tool-ball-3').click();
    await page.getByTestId('cam-tools-apply').click();
    await expect(page.getByTestId('cam-tools-panel')).toHaveCount(0);

    // Compute 3D Parallel Finishing in worker and verify viewport toolpath + .nc G-code.
    await page.getByTestId('rail-cam-finishing').click();
    await expect(page.getByTestId('cam-finishing-panel')).toBeVisible();
    await page.getByTestId('cam-finish-stepover').fill('2.5');
    await page.getByTestId('cam-generate-btn').click();
    await expect(page.getByTestId('cam-status-summary')).toBeVisible({ timeout: 30_000 });
    const segCount = Number(
      await page.getByTestId('world-view-canvas').getAttribute('data-cam-segments'),
    );
    expect(segCount).toBeGreaterThan(10);
    const ncPreview = await page.getByTestId('cam-nc-preview').textContent();
    expect(ncPreview).toContain('G21');
    expect(ncPreview).toContain('G54');
    expect(ncPreview).toContain('M3 ');
    expect(ncPreview).toContain('G1 ');
    await page.getByTestId('cam-finishing-close').click();

    // Switch back to Part with Alt+2, then re-enter CAM via Alt+6.
    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
  });
});
