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
      await page.getByTestId('rail-more').click();
      await expect(page.getByTestId('more-menu')).toBeVisible();
      await page.getByTestId('more-rename').click();
      await page.getByTestId('file-rename-input').fill('Bracket');
      await page.getByTestId('file-rename-apply').click();
      await expect(page.getByTestId('top-rail-project-name')).toHaveText('Bracket');

      if (!(await page.getByTestId('more-menu').isVisible())) {
        await page.getByTestId('rail-more').click();
      }
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('more-export-3da').click();
      const download = await downloadPromise;
      const archivePath = testInfo.outputPath('bracket.3da');
      await download.saveAs(archivePath);

      if (!(await page.getByTestId('more-menu').isVisible())) {
        await page.getByTestId('rail-more').click();
      }
      await page.getByTestId('more-new-project').click();
      await expect(page.getByTestId('top-rail-project-name')).not.toHaveText('Bracket');

      await page.getByTestId('file-open-input').setInputFiles(archivePath);
      await expect(page.getByTestId('top-rail-project-name')).toHaveText('Bracket');

      await page.getByTestId('file-open-input').setInputFiles('e2e/fixtures/tri.stl');
      await page.getByTestId('top-rail-outliner').click();
      await expect(page.getByTestId('outliner-panel').getByText('Import 1')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });
});
