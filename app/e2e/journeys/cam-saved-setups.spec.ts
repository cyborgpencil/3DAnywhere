import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const FOLD_SAFE_RIGHT_PX = 368.5;

test.describe('CAM Mode Saved Setups & SMW Fixture Plate Preset', () => {
  test.use({ actionTimeout: 15_000 });

  test('auto-preserves Current Setup, switches to SMW Fixture Plate, saves offline across reload, duplicates, renames, and deletes', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Desktop saved setups workflow runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    await gotoApp(page, '/?3da-test=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await page.getByTestId('rail-cam-setup').click();
    await expect(page.getByTestId('cam-setup-panel')).toBeVisible();

    // Auto-preserved Current Setup badge appears on first load.
    await expect(page.getByTestId('cam-saved-setup-badge')).toHaveText('Auto-preserved');
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText('Current Setup');

    // Switch to built-in SMW Fixture Plate preset.
    await page.getByTestId('cam-saved-setup-select').selectOption('preset-smw-fixture-plate');
    await expect(page.getByTestId('cam-saved-setup-badge')).toHaveText('Built-in');
    await expect(page.getByTestId('cam-setup-fixed-x')).toHaveValue('306');
    await expect(page.getByTestId('cam-setup-fixed-y')).toHaveValue('222');
    await expect(page.getByTestId('cam-setup-fixed-z')).toHaveValue('18');
    await expect(page.getByTestId('cam-setup-travel-info')).toContainText('not an error');
    await expect(page.getByTestId('cam-setup-smw-ref')).toContainText('17.8 mm');
    await expect(page.getByTestId('cam-setup-save')).toBeDisabled();
    await expect(page.getByTestId('cam-setup-delete')).toBeDisabled();

    // Switch grid to Metric M6, edit stock Z from 18 to 12 cleanly, and Save As.
    await page.getByTestId('cam-setup-plate-grid-kind').selectOption('metric-m6');
    const zInput = page.getByTestId('cam-setup-fixed-z');
    await zInput.click();
    await zInput.fill('');
    await zInput.fill('12');
    await zInput.blur();
    await expect(zInput).toHaveValue('12');

    await page.getByTestId('cam-setup-save-as').click();
    await page.getByTestId('cam-setup-name-input').fill('Oak Relief Plate');
    await page.getByTestId('cam-setup-name-confirm').click();
    await expect(page.getByTestId('cam-saved-setup-badge')).toHaveText('Saved');
    await expect(page.getByTestId('cam-setup-apply')).toBeEnabled();

    // Reload page and confirm offline persistence survives reload.
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await page.getByTestId('rail-cam-setup').click();
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText('Oak Relief Plate');
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText('Current Setup');
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText('SMW Fixture Plate');
    await expect(page.getByTestId('cam-setup-fixed-z')).toHaveValue('12');
    await expect(page.getByTestId('cam-setup-plate-grid-kind')).toHaveValue('metric-m6');

    // Duplicate & Rename.
    await page.getByTestId('cam-setup-duplicate').click();
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText(
      'Oak Relief Plate (Copy)',
    );
    await page.getByTestId('cam-setup-rename').click();
    await page.getByTestId('cam-setup-name-input').fill('Walnut Plate');
    await page.getByTestId('cam-setup-name-confirm').click();
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText('Walnut Plate');

    // Delete cancel keeps setup; confirm removes it.
    await page.getByTestId('cam-setup-delete').click();
    await expect(page.getByTestId('cam-setup-delete-modal')).toContainText('Walnut Plate');
    await page.getByTestId('cam-setup-delete-cancel').click();
    await expect(page.getByTestId('cam-saved-setup-select')).toContainText('Walnut Plate');

    await page.getByTestId('cam-setup-delete').click();
    await page.getByTestId('cam-setup-delete-confirm').click();
    await expect(page.getByTestId('cam-saved-setup-select')).not.toContainText('Walnut Plate');
  });

  test('renders crease-safe panel and right-of-fold delete modal with >=44px touch targets on inner screen', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen layout test runs on inner-screen-touch project');
    }
    test.setTimeout(90_000);
    await gotoApp(page, '/?3da-test=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await page.getByTestId('rail-cam-setup').click();

    const panel = page.getByTestId('cam-setup-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) {
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(FOLD_SAFE_RIGHT_PX);
    }
    const selectBox = await page.getByTestId('cam-saved-setup-select').boundingBox();
    expect(selectBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('cam-saved-setup-select').selectOption('preset-smw-fixture-plate');
    await page.getByTestId('cam-setup-save-as').click();
    await page.getByTestId('cam-setup-name-input').fill('Fold Setup');
    await page.getByTestId('cam-setup-name-confirm').click();

    await page.getByTestId('cam-setup-delete').click();
    const modal = page.getByTestId('cam-setup-delete-modal');
    await expect(modal).toBeVisible();
    const modalBox = await modal.boundingBox();
    expect(modalBox).not.toBeNull();
    if (modalBox) {
      expect(modalBox.x).toBeGreaterThanOrEqual(376);
    }
    const confirmBox = await page.getByTestId('cam-setup-delete-confirm').boundingBox();
    expect(confirmBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.getByTestId('cam-setup-delete-confirm').click();
    await expect(modal).toHaveCount(0);
  });
});
