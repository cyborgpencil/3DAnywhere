import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('wider SVG export', () => {
  test('exports two visible sketches with named groups, native circle, and dashed construction line', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.evaluate(() => {
        Reflect.deleteProperty(window, 'showSaveFilePicker');
      });

      // Sketch 1: rectangle + one construction line.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -120, dy: 80 });
      await driver.tap({ dx: 120, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.line').click();
      await page.getByTestId('popup-option-type-construction').click();
      await driver.tap({ dx: -120, dy: 0 });
      await driver.tap({ dx: 120, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      // Sketch 2 on XY: circle.
      await page.getByTestId('bottom-tab-add').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);

      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 60, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      // Open Export SVG from Settings.
      await page.getByTestId('rail-settings').click();
      await page.getByTestId('settings-export-svg').click();
      await expect(page.getByTestId('svg-export-dialog')).toBeVisible();

      await expect(page.getByTestId('svg-export-what-selection')).toBeDisabled();
      await expect(page.getByTestId('svg-export-stroke')).toHaveValue('0.25');
      await expect(page.getByTestId('svg-export-viewbox')).toContainText('fit to geometry + 2 mm');

      await page.getByTestId('svg-export-what-visible').click();
      await expect(page.getByTestId('svg-export-name')).toHaveValue('untitled.svg');
      await page.getByTestId('svg-export-curves-native').click();
      await page.getByTestId('svg-export-dashed').click();
      await page.getByTestId('svg-export-layers-per-sketch').click();
      await expect(page.getByTestId('svg-export-summary')).toContainText('2 sketches · 6 entities');

      // Save 1280x720 screenshot of the open dialog.
      const shotPath = testInfo.outputPath('svg-wider-export-01.png');
      await page.screenshot({ path: shotPath });
      await testInfo.attach('svg-wider-export-01.png', {
        path: shotPath,
        contentType: 'image/png',
      });

      // Trigger Export and verify the downloaded SVG markup.
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('svg-export-apply').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('untitled.svg');
      await expect(page.getByTestId('svg-export-dialog')).toHaveCount(0);

      const svgPath = testInfo.outputPath('exported.svg');
      await download.saveAs(svgPath);
      const svgText = await readFile(svgPath, 'utf8');

      expect(svgText).toContain('id="Sketch-1" data-name="Sketch 1"');
      expect(svgText).toContain('id="Sketch-2" data-name="Sketch 2"');
      expect(svgText).toContain('<circle ');
      expect(svgText).toContain('stroke-dasharray=');
      expect(svgText).toContain('<line ');
      expect(svgText).toContain('stroke-width="0.25"');
      expect(svgText).toContain('mm"');

      // Reopen via Ctrl+Shift+E and close with Escape.
      await page.keyboard.press('Control+Shift+E');
      await expect(page.getByTestId('svg-export-dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('svg-export-dialog')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
