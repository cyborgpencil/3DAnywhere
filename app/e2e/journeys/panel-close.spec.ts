import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

async function clickOutsideCanvas(page: Page, side: 'left' | 'right' = 'left'): Promise<void> {
  const box = await page.getByTestId('app-canvas').boundingBox();
  if (!box) throw new Error('Canvas bounding box missing.');
  const xRatio = side === 'right' ? 0.75 : 0.25;
  await page.mouse.click(box.x + box.width * xRatio, box.y + box.height * 0.5);
}

test.describe('One-click panel close and dialog OK/Apply closing (B2)', () => {
  test('menus, Features, and Outliner close in one click and OK/Apply closes dialogs', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered on desktop and inner-screen.');
    test.setTimeout(240_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Settings: open -> close via outside click in 1 click.
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await clickOutsideCanvas(page, 'left');
    await expect(page.getByTestId('settings-menu')).toHaveCount(0);

    // Settings at 1280x720: fits viewport without clipping Diagnostics/About and closes when opening Diagnostics.
    if (testInfo.project.name === 'desktop-mouse') {
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      const diagBtn = page.getByTestId('settings-diagnostics');
      const aboutBtn = page.getByTestId('settings-about');
      const diagBox = await diagBtn.boundingBox();
      const aboutBox = await aboutBtn.boundingBox();
      expect(diagBox).not.toBeNull();
      expect(aboutBox).not.toBeNull();
      expect((aboutBox?.y ?? 999) + (aboutBox?.height ?? 0)).toBeLessThanOrEqual(720);
      await diagBtn.click();
      await expect(page.getByTestId('settings-menu')).toHaveCount(0);
      await expect(page.getByTestId('diagnostics-modal')).toBeVisible();
      await page.keyboard.press('Escape');
    }

    // Settings: open -> close via x button in 1 click.
    await page.getByTestId('rail-settings').click();
    await page.getByTestId('settings-menu-close').click();
    await expect(page.getByTestId('settings-menu')).toHaveCount(0);

    // Files: open -> close via outside click, then x button.
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-menu')).toBeVisible();
    await clickOutsideCanvas(page, 'left');
    await expect(page.getByTestId('files-menu')).toHaveCount(0);
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-menu-close').click();
    await expect(page.getByTestId('files-menu')).toHaveCount(0);

    // Show & Snap: open -> close via x / outside click in 1 click.
    await page.getByTestId('rail-show').click();
    await expect(page.getByTestId('show-menu')).toBeVisible();
    await page.getByTestId('show-menu-close').click();
    await expect(page.getByTestId('show-menu')).toHaveCount(0);

    await page.getByTestId('rail-snap').click();
    await expect(page.getByTestId('snap-menu')).toBeVisible();
    await clickOutsideCanvas(page, 'left');
    await expect(page.getByTestId('snap-menu')).toHaveCount(0);

    // Features panel: open -> close via outside click in 1 click.
    await page.getByTestId('rail-pull-left').click();
    await expect(page.getByTestId('features-panel')).toBeVisible();
    await clickOutsideCanvas(page, 'right');
    await expect(page.getByTestId('features-panel')).toHaveCount(0);

    // Outliner panel: open -> close via outside click in 1 click.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await clickOutsideCanvas(page, 'left');
    await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

    // Sketch tool with numeric field editing open: Cancel resets active shape in 1 click.
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: 20, dy: 20 });
    await driver.tap({ dx: 140, dy: 120 });
    await expect(page.getByTestId('tool-popup')).toBeVisible();
    await page.getByTestId('popup-field-width').click();
    await page.getByTestId('tool-popup-cancel').click();
    await expect(page.getByTestId('popup-input-width')).toHaveCount(0);
    await expect(page.getByTestId('popup-field-width')).toContainText('0.00 mm');

    // Draw closed rect and switch to Select; Move Cancel closes dialog in 1 click even while editing field.
    await driver.tap({ dx: 20, dy: 20 });
    await driver.tap({ dx: 140, dy: 120 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('rail-select').click();
    await expect(page.getByTestId('tool-popup')).toHaveCount(0);

    await page.getByTestId('rail-move').click();
    await expect(page.getByTestId('move-panel')).toBeVisible();
    await page.getByTestId('move-x').click();
    await page.getByTestId('move-cancel').click();
    await expect(page.getByTestId('move-panel')).toHaveCount(0);

    // Switch to Part -> Extrude Apply closes dialog in 1 click even while editing Depth.
    await harness.startKernel();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: 480_000,
    });
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-distance').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  });
});
