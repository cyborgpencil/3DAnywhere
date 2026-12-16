import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

test.describe('Default ground and sketch grid visibility (B1)', () => {
  test('grid is ON by default in Sketch 2D/3D, Part, and CAM and toggles via Shift+G and Settings', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered on desktop and inner-screen.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Sketch 2D default: grid visible.
    const sketchSvg = page.getByTestId('sketch-svg');
    await expect(sketchSvg).toHaveAttribute('data-grid-visible', 'true');

    // Orbit to Sketch 3D: world grid visible.
    await driver.viewOrbit({ dx: 0, dy: 0 }, { dx: 60, dy: -40 });
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    const worldCanvas = page.getByTestId('world-view-canvas');
    await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');

    // Part mode: world grid visible by default.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');

    // CAM mode (Alt+6): world grid visible by default.
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');

    // Shift+G toggles grid OFF then back ON in 3D view.
    await page.keyboard.press('Shift+G');
    await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'false');
    await page.keyboard.press('Shift+G');
    await expect(worldCanvas).toHaveAttribute('data-grid-visible', 'true');

    // Return to Draw/Sketch 2D and verify Settings -> Show grid toggles grid state.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
    await page.getByTestId('bottom-ctx-action-0').click();
    await page.getByTestId('view-cube-face-top').click();
    await expect(sketchSvg).toHaveAttribute('data-grid-visible', 'true');

    await page.getByTestId('rail-settings').click();
    const showGridToggle = page.getByTestId('settings-locked-view-grid');
    await expect(showGridToggle).toContainText('Show grid');
    await expect(showGridToggle).toContainText('ON');
    await showGridToggle.click();
    await expect(showGridToggle).toContainText('OFF');
    await expect(sketchSvg).toHaveAttribute('data-grid-visible', 'false');
    await showGridToggle.click();
    await expect(showGridToggle).toContainText('ON');
    await expect(sketchSvg).toHaveAttribute('data-grid-visible', 'true');
  });
});
