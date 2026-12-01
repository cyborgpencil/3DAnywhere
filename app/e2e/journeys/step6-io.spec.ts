import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('step 6 import, export, and project files journey', () => {
  test('renames, exports and reopens a .3da, then imports an STL body', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('bottom-files').click();
      await expect(page.getByTestId('files-menu')).toBeVisible();
      await page.getByTestId('files-rename').click();
      await page.getByTestId('file-rename-input').fill('Bracket');
      await page.getByTestId('file-rename-apply').click();
      await expect(page.getByTestId('status-pill')).toContainText('Bracket');
      await expect(page.getByTestId('bottom-files')).toContainText('Files');
      await expect(page.getByTestId('bottom-files')).toContainText('Bracket');

      if (!(await page.getByTestId('files-menu').isVisible())) {
        await page.getByTestId('bottom-files').click();
      }
      await expect(page.getByTestId('files-project-name')).toHaveText('Bracket');
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('files-export-3da').click();
      const download = await downloadPromise;
      const archivePath = testInfo.outputPath('bracket.3da');
      await download.saveAs(archivePath);

      if (!(await page.getByTestId('files-menu').isVisible())) {
        await page.getByTestId('bottom-files').click();
      }
      await page.getByTestId('files-new-project').click();
      await expect(page.getByTestId('status-pill')).not.toContainText('Bracket');

      await page.getByTestId('file-open-input').setInputFiles(archivePath);
      await expect(page.getByTestId('status-pill')).toContainText('Bracket');

      await page.getByTestId('file-open-input').setInputFiles('e2e/fixtures/tri.stl');
      await page.getByTestId('rail-features').click();
      await page.getByTestId('features-open-outliner').click();
      await expect(page.getByTestId('outliner-panel').getByText('Import 1')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });
});
