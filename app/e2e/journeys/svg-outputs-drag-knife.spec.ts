import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('SVG outputs step 4: Drag knife and Laser kerf', () => {
  test('exports Drag knife HPGL (.plt) with swivel preview and Laser kerf offset path', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(120_000);

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Draw a rectangle on the right half (dx: 40..180, dy: 60..-60).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 40, dy: 60 });
      await driver.tap({ dx: 180, dy: -60 });
      await page.getByTestId('tool-popup-apply').click();

      // Draw a closed triangle next to it (dx: 220..360, dy: 60..-60).
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 220, dy: 60 });
      await driver.tap({ dx: 360, dy: 60 });
      await driver.tap({ dx: 290, dy: -60 });
      await driver.tap({ dx: 220, dy: 60 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      // Open Files > Export for machine… and choose Drag knife.
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();

      await page.getByTestId('machine-kind-drag-knife').click();
      await expect(page.getByTestId('machine-kind-drag-knife')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('machine-knife-format-row')).toBeVisible();
      await expect(page.getByTestId('machine-knife-format-gcode')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('machine-controller-row')).toBeVisible();
      await expect(page.getByTestId('machine-knife-offset')).toHaveValue('0.25');
      await expect(page.getByTestId('machine-knife-swivel')).toHaveValue('30');
      await expect(page.getByTestId('machine-knife-down')).toHaveValue('-0.6');
      await expect(page.getByTestId('machine-knife-up')).toHaveValue('2');
      await expect(page.getByTestId('machine-swivel-loop').first()).toBeAttached();

      const shot = testInfo.outputPath('svg-out-09-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-09-built.png', { path: shot, contentType: 'image/png' });

      // Switch Format to HPGL, assert .plt file name, and download HPGL output.
      await page.getByTestId('machine-knife-format-hpgl').click();
      await expect(page.getByTestId('machine-controller-row')).toBeHidden();
      await expect(page.getByTestId('machine-knife-z-row')).toBeHidden();
      await expect(page.getByTestId('machine-file-name')).toHaveValue(/\.plt$/);

      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('machine-export-apply').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toMatch(/\.plt$/);
      const pltPath = testInfo.outputPath(download.suggestedFilename());
      await download.saveAs(pltPath);
      const hpgl = readFileSync(pltPath, 'utf8');
      expect(hpgl.startsWith('IN;SP1;')).toBe(true);
      expect(hpgl.endsWith('PU;SP0;')).toBe(true);

      // Reopen Export for machine, switch to Laser, set Kerf 0.1 mm, and verify offset preview.
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
      await page.getByTestId('machine-kind-laser').click();
      await expect(page.getByTestId('machine-kerf')).toBeVisible();
      await page.getByTestId('machine-kerf').fill('0.1');
      await expect(page.getByTestId('machine-kerf-path').first()).toBeAttached();
    } finally {
      await driver.dispose();
    }
  });
});
