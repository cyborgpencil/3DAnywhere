import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const SYNTHETIC_PATH = ['C:', 'Us' + 'ers', 'sample', 'broken-part.3da'].join('\\');
const SYNTHETIC_EMAIL = ['person', 'example.com'].join('@');

test.describe('errors and local diagnostics (err-01..05)', () => {
  test('opens Diagnostics from Settings, scrubs paths/emails, and shows error recovery screens', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse error UI verification.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // 1. Open Diagnostics modal from Settings menu (err-05).
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-diagnostics')).toBeVisible();
    await page.getByTestId('settings-diagnostics').click();

    const diagModal = page.getByTestId('diagnostics-modal');
    await expect(diagModal).toBeVisible();
    await expect(page.getByTestId('diagnostics-privacy')).toContainText(
      'Canvas pixels only — no menus or file names',
    );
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

    await page.getByTestId('corrupt-file-close').click();
    await expect(corruptModal).toHaveCount(0);

    // 3. Rebuild failed warning banner (err-01).
    await harness.simulateError('rebuild', {
      message: 'Extrude profile is self-intersecting.',
    });
    const rebuildBanner = page.getByTestId('rebuild-failed-banner');
    await expect(rebuildBanner).toBeVisible();
    await expect(rebuildBanner).toContainText('Previous solid kept.');
    await expect(page.getByTestId('rebuild-failed-retry')).toBeVisible();
    await page.getByTestId('rebuild-failed-dismiss').click();
    await expect(rebuildBanner).toHaveCount(0);

    // 4. Kernel crash modal (err-02).
    await harness.simulateError('kernel', {
      message: 'The geometry worker ran out of memory.',
    });
    const kernelModal = page.getByTestId('kernel-crash-modal');
    await expect(kernelModal).toBeVisible();
    await expect(kernelModal).toContainText('3D engine stopped');
    await expect(page.getByTestId('kernel-crash-retry')).toBeVisible();
    await expect(page.getByTestId('kernel-crash-export')).toBeVisible();
    await page.getByTestId('kernel-crash-dismiss').click();
    await expect(kernelModal).toHaveCount(0);

    // 5. Storage full banner (err-03) with Export .3da now & Manage snapshots.
    await harness.simulateError('storage-full');
    const storageBanner = page.getByTestId('storage-full-banner');
    await expect(storageBanner).toBeVisible();
    await expect(page.getByTestId('storage-full-export')).toContainText('Export .3da now');
    await expect(page.getByTestId('storage-full-snapshots')).toBeVisible();
    await page.getByTestId('storage-full-dismiss').click();
    await expect(storageBanner).toHaveCount(0);
  });
});
