import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('step 7 About and licence summary', () => {
  test('opens About from Settings and closes it', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true });
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await page.getByTestId('settings-about').click();
      await expect(page.getByTestId('about-dialog')).toBeVisible();
      await expect(page.getByTestId('about-dialog')).toContainText('LGPL-2.1');
      await page.getByTestId('about-close').click();
      await expect(page.getByTestId('about-dialog')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
