import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

test.describe('CAM Mode v1 Setup, 10-Point WCS, Fixtures & Setup Sheet (cam-setup)', () => {
  test.use({ actionTimeout: 12_000 });

  test('renders v1 controls behind ?flag-camV1=1, picks 10-pt WCS/G59.1/fixtures/flip, and opens Setup Sheet modal', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'CAM setup desktop workflow runs on desktop-mouse project');
    }
    test.setTimeout(90_000);
    await gotoApp(page, '/?3da-test=1&flag-camV1=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await page.getByTestId('rail-cam-setup').click();
    await expect(page.getByTestId('cam-setup-panel')).toBeVisible();
    await expect(page.getByTestId('cam-setup-wcs-10pt')).toBeVisible();

    await page.getByTestId('cam-setup-machine').selectOption('smoothie');
    await page.getByTestId('cam-wcs-pt-stock-top-front-left').click();
    await page.getByTestId('cam-setup-wcs-code').selectOption('G59.1');
    await page.getByTestId('cam-setup-fixture').selectOption('smw-and-vise');
    await expect(page.getByTestId('cam-setup-stock-size')).toContainText('G59.1');

    await page.getByTestId('cam-flip-x').click();
    await expect(page.getByTestId('cam-setup-stock-size')).toContainText('G59.2');

    await page.getByTestId('cam-setup-sheet-btn').click();
    await expect(page.getByTestId('cam-setup-sheet-modal')).toBeVisible();
    await expect(page.getByTestId('cam-setup-sheet-modal')).toContainText(
      'Probing & Zeroing Checklist',
    );
    await page.getByTestId('cam-setup-sheet-close').click();
    await expect(page.getByTestId('cam-setup-sheet-modal')).toHaveCount(0);

    await page.getByTestId('cam-setup-apply').click();
    await expect(page.getByTestId('cam-setup-panel')).toHaveCount(0);
  });
});
