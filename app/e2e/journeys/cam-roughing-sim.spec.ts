import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

test.describe('CAM Mode: 3D Roughing, Drilling, Multi-WCS Post & Stock Simulation (C19-C21)', () => {
  test.use({ actionTimeout: 12_000 });

  test('runs 3D pocket roughing (G55 + GRBL), G83 peck drilling, and heightfield stock removal simulation', async ({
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

    // Seed 20x20x10 solid body.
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

    // Enter CAM Mode via Alt+6 and configure GRBL + G55 WCS.
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await expect(page.getByTestId('status-pill')).toContainText('CAM');
    await expect(page.getByTestId('status-pill')).not.toContainText('Part 1');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-cam-machine', 'true');
    await page.getByTestId('rail-cam-setup').click();
    await page.getByTestId('cam-setup-machine').selectOption('grbl');
    await page.getByTestId('cam-setup-wcs-code').selectOption('G55');
    await page.getByTestId('cam-setup-apply').click();
    await expect(page.getByTestId('cam-setup-panel')).toHaveCount(0);

    // Generate 3D Pocket Roughing toolpath and check G55 + GRBL .nc preview.
    await page.getByTestId('rail-cam-roughing').click();
    await expect(page.getByTestId('cam-roughing-panel')).toBeVisible();
    await expect(page.locator('[data-testid="cam-roughing-panel"] h2')).toHaveCount(0);
    const genBg = await page
      .getByTestId('cam-rough-generate-btn')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(genBg).not.toBe('rgb(239, 239, 239)');
    await page.getByTestId('cam-rough-stepover').fill('3');
    await page.getByTestId('cam-rough-stepdown').fill('3');
    await page.getByTestId('cam-rough-generate-btn').click();
    await expect(page.getByTestId('cam-rough-summary')).toBeVisible({ timeout: 30_000 });
    const roughSegs = Number(
      await page.getByTestId('world-view-canvas').getAttribute('data-cam-segments'),
    );
    expect(roughSegs).toBeGreaterThan(4);
    const roughNc = await page.getByTestId('cam-nc-preview').textContent();
    expect(roughNc).toContain('G55');
    expect(roughNc).toContain('Post: grbl');
    await page.getByTestId('cam-rough-close').click();

    // Run 3D Material-Removal Simulation over the generated toolpath.
    await expect(page.getByTestId('rail-cam-simulate')).toBeEnabled();
    await page.getByTestId('rail-cam-simulate').click();
    await expect(page.getByTestId('cam-sim-panel')).toBeVisible();
    await page.getByTestId('cam-sim-run-btn').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-cam-sim-mesh',
      'true',
      {
        timeout: 30_000,
      },
    );
    const statsText = await page.getByTestId('cam-sim-stats').textContent();
    expect(statsText).toContain('Removed:');
    expect(statsText).toContain('Gouges: 0');
    expect(statsText).toContain('Rapids: 0');
    await page.getByTestId('cam-sim-close').click();

    // Generate peck drilling on GRBL and confirm canned G83/G80 cycles are expanded into G0/G1 moves.
    await page.getByTestId('rail-cam-drilling').click();
    await expect(page.getByTestId('cam-drilling-panel')).toBeVisible();
    await page.getByTestId('cam-drill-g83').click();
    await page.getByTestId('cam-drill-generate-btn').click();
    await expect(page.getByTestId('cam-drill-summary')).toBeVisible({ timeout: 30_000 });
    const drillNc = (await page.getByTestId('cam-nc-preview').textContent()) ?? '';
    expect(drillNc).toContain('G21 G90 G17 G94');
    expect(drillNc).toContain('G0 ');
    expect(drillNc).toContain('G1 ');
    expect(drillNc).not.toContain('G83');
    expect(drillNc).not.toContain('G80');
    expect(drillNc).not.toContain('G20');
    expect(drillNc).not.toContain('G28.1');
  });
});
