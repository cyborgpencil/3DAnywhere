import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, resolveAppEntryPath } from '../drivers';
import {
  drawCenteredRect,
  resetSketchScene,
  switchToPartAndWaitKernel,
} from '../frame-check/scenarios/scenarioHelpers';

test.describe('settings, storage & diagnostics, about & update (set-01..03)', () => {
  test('gates Storage & diagnostics off by default, then exercises set-01..03 with flag on', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse settings verification.');
    const entry = resolveAppEntryPath();

    // 1. Default flag OFF hides Storage & diagnostics… row in Settings menu.
    await page.goto(entry);
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await expect(page.getByTestId('settings-storage-diagnostics')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 2. Enable storageDiagnosticsPanel flag via URL query and build a Part solid.
    const flaggedUrl = new URL(entry, 'http://127.0.0.1');
    flaggedUrl.searchParams.set('flag-storageDiagnosticsPanel', '1');
    await page.goto(`${flaggedUrl.pathname}${flaggedUrl.search}`);
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });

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

    // 3. Open Settings (set-01) -> Storage & diagnostics (set-02).
    await page.getByTestId('rail-settings').click();
    const storageRow = page.getByTestId('settings-storage-diagnostics');
    await expect(storageRow).toBeVisible();
    await storageRow.click();

    const modal = page.getByTestId('storage-diagnostics-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('storage-diag-quota')).toContainText(/used|Quota unavailable/);
    await expect(page.getByTestId('storage-diag-bar')).toHaveAttribute('role', 'progressbar');
    await expect(page.getByTestId('storage-diag-counts')).toContainText('project');
    await expect(page.getByTestId('storage-diag-last-export')).toContainText('Not exported yet');
    await expect(page.getByTestId('storage-diag-log-stats')).toContainText('200 entries');

    // Focus wrap inside Storage & diagnostics modal.
    await expect(page.getByTestId('storage-diag-open-diagnostics')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('storage-diag-close')).toBeFocused();

    // Direct Export log (.json) shows exported feedback.
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('storage-diag-export-json').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('3danywhere-diagnostics.json');
    await expect(page.getByTestId('storage-diag-status')).toContainText('Exported .json');

    // Open Diagnostics… transitions directly to DiagnosticsModal (err-05).
    await page.getByTestId('storage-diag-open-diagnostics').click();
    await expect(modal).toHaveCount(0);
    await expect(page.getByTestId('diagnostics-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('diagnostics-modal')).toHaveCount(0);

    // 4. Export .3da updates Last .3da export timestamp in Storage & diagnostics.
    await page.getByTestId('rail-settings').click();
    const export3daPromise = page.waitForEvent('download');
    await page.getByTestId('settings-export-3da').click();
    await export3daPromise;
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-storage-diagnostics').click();
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('storage-diag-last-export')).toContainText('Today,');

    // Manage snapshots… closes modal and opens Files menu (where Snapshots live).
    await page.getByTestId('storage-diag-snapshots').click();
    await expect(modal).toHaveCount(0);
    await expect(page.getByTestId('files-menu')).toBeVisible();
    await page.keyboard.press('Escape');

    // 5. AboutDialog + Update available prompt (set-03).
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-about').click();
    const aboutDialog = page.getByTestId('about-dialog');
    await expect(aboutDialog).toBeVisible();
    await expect(aboutDialog).toContainText('About 3DAnywhere');
    await expect(aboutDialog).toContainText('LGPL-2.1');
    await expect(aboutDialog).toContainText('licenses/');

    await harness.simulateUpdate(true);
    const updatePrompt = page.getByTestId('update-prompt');
    await expect(updatePrompt).toBeVisible();
    await expect(page.getByTestId('update-prompt-accept')).toContainText('Save & update');
    await expect(page.getByTestId('update-prompt-dismiss')).toContainText('Later');

    await page.getByTestId('update-prompt-dismiss').click();
    await expect(updatePrompt).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(aboutDialog).toHaveCount(0);
    await driver.dispose();
  });
});
