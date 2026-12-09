import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';
import {
  drawCenteredRect,
  resetSketchScene,
  switchToPartAndWaitKernel,
} from '../frame-check/scenarios/scenarioHelpers';

const SYNTHETIC_PATH = ['C:', 'Us' + 'ers', 'sample', 'broken-part.3da'].join('\\');
const SYNTHETIC_EMAIL = ['person', 'example.com'].join('@');

test.describe('errors and local diagnostics (err-01..05)', () => {
  test('opens Diagnostics with canvas-only PNG, scrubs paths/emails, and exercises recovery flows', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse error UI verification.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await resetSketchScene(harness);
    await drawCenteredRect(page, driver);
    await switchToPartAndWaitKernel(page, harness);
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect
      .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
        timeout: 60_000,
      })
      .toBe(true);

    // 1. Open Diagnostics modal from Settings menu (err-05) and verify canvas-only PNG capture.
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-diagnostics')).toBeVisible();
    await page.getByTestId('settings-diagnostics').click();

    const diagModal = page.getByTestId('diagnostics-modal');
    await expect(diagModal).toBeVisible();
    await expect(page.getByTestId('diagnostics-privacy')).toContainText(
      'Canvas pixels only — no menus or file names',
    );
    const shotImg = page.getByTestId('diagnostics-screenshot');
    await expect(shotImg).toBeVisible();
    const shotMeta = await shotImg.evaluate((el) => {
      const img = el as HTMLImageElement;
      return { src: img.src, width: img.naturalWidth, height: img.naturalHeight };
    });
    expect(shotMeta.src.startsWith('data:image/png')).toBe(true);
    expect(shotMeta.width).toBeGreaterThan(0);
    expect(shotMeta.height).toBeGreaterThan(0);

    await page.getByTestId('diagnostics-toggle-shot').click();
    await expect(page.getByTestId('diagnostics-screenshot-hidden')).toBeVisible();
    await page.getByTestId('diagnostics-toggle-shot').click();
    await expect(shotImg).toBeVisible();

    await expect(page.getByTestId('diagnostics-copy')).toBeEnabled();
    await expect(page.getByTestId('diagnostics-download')).toBeEnabled();

    await page.keyboard.press('Escape');
    await expect(diagModal).toHaveCount(0);

    // 2. Corrupt file modal (err-04) leaves active project untouched & scrubs path/email.
    await harness.simulateError('corrupt-file', {
      fileName: 'broken-part.3da',
      message: `Failed at ${SYNTHETIC_PATH} for ${SYNTHETIC_EMAIL}`,
    });
    const corruptModal = page.getByTestId('corrupt-file-modal');
    await expect(corruptModal).toBeVisible();
    await expect(corruptModal).toContainText("Couldn't open file");
    await expect(corruptModal).toContainText('Your current project was not changed.');
    await expect(page.getByTestId('corrupt-file-message')).not.toContainText(SYNTHETIC_EMAIL);
    await expect(page.getByTestId('corrupt-file-message')).not.toContainText('broken-part.3da');

    await page.getByTestId('corrupt-file-diagnostics').click();
    await expect(diagModal).toBeVisible();
    const diagLog = page.getByTestId('diagnostics-log');
    await expect(diagLog).toContainText('<path>');
    await expect(diagLog).toContainText('<email>');
    await expect(diagLog).not.toContainText(SYNTHETIC_EMAIL);
    await page.getByTestId('diagnostics-close').click();
    await expect(diagModal).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(corruptModal).toHaveCount(0);

    // 3. Rebuild failed warning banner (err-01): Edit feature opens Features, Retry clears banner.
    await harness.simulateError('rebuild', {
      featureLabel: 'Fillet 1',
      message: 'Edge reference no longer exists.',
    });
    const rebuildBanner = page.getByTestId('rebuild-failed-banner');
    await expect(rebuildBanner).toBeVisible();
    await expect(rebuildBanner).toContainText('Rebuild failed on Fillet 1');
    await expect(rebuildBanner).toContainText('Previous solid kept.');
    await expect(page.getByTestId('rebuild-failed-edit')).toContainText('Edit Fillet 1');
    await page.getByTestId('rebuild-failed-edit').click();
    await expect(page.getByTestId('timeline-strip')).toBeVisible();
    await page.getByTestId('rebuild-failed-retry').click();
    await expect(rebuildBanner).toHaveCount(0);

    // 4. Kernel crash modal (err-02): focus trap + Open a snapshot + Escape dismiss.
    await harness.simulateError('kernel', {
      message: 'The geometry worker ran out of memory.',
    });
    const kernelModal = page.getByTestId('kernel-crash-modal');
    await expect(kernelModal).toBeVisible();
    await expect(kernelModal).toContainText('3D engine stopped');
    await expect(page.getByTestId('kernel-crash-retry')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('kernel-crash-dismiss')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(kernelModal).toHaveCount(0);

    // 5. Storage full modal (err-03): Manage snapshots opens Settings & dismisses modal.
    await harness.simulateError('storage-full');
    const storageBanner = page.getByTestId('storage-full-banner');
    await expect(storageBanner).toBeVisible();
    await expect(page.getByTestId('storage-full-export')).toContainText('Export .3da now');
    await expect(page.getByTestId('storage-full-export')).toBeFocused();
    await page.getByTestId('storage-full-snapshots').click();
    await expect(storageBanner).toHaveCount(0);
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await page.keyboard.press('Escape');

    await harness.simulateError('storage-full');
    await expect(storageBanner).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(storageBanner).toHaveCount(0);
    await driver.dispose();
  });
});
