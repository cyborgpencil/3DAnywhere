import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('SVG outputs step 5: DXF export for cutters and laser', () => {
  test('exports Drag knife DXF (.dxf) and HPGL (.plt) with clean untitled.* filenames and previews Laser DXF kerf', async ({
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

      // Draw a rectangle and a circle inside/beside it on the right half of the canvas.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 40, dy: 80 });
      await driver.tap({ dx: 280, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 160, dy: 0 });
      await driver.tap({ dx: 200, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      // Open Files > Export for machine…
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();

      const machineBtns = page.getByTestId('machine-kind-row').locator('button');
      await expect(machineBtns).toHaveCount(4);
      await expect(machineBtns.nth(0)).toHaveText('Laser');
      await expect(machineBtns.nth(1)).toHaveText('Pen plotter');
      await expect(machineBtns.nth(2)).toHaveText('Drag knife');
      await expect(machineBtns.nth(3)).toHaveText('CNC router');

      // Choose Drag knife -> untitled.gcode; Format HPGL -> untitled.plt.
      await page.getByTestId('machine-kind-drag-knife').click();
      await expect(page.getByTestId('machine-file-name')).toHaveValue('untitled.gcode');

      await page.getByTestId('machine-knife-format-hpgl').click();
      await expect(page.getByTestId('machine-file-name')).toHaveValue('untitled.plt');

      // Choose Format DXF -> untitled.dxf, hide controller/knife rows, show Export column.
      await page.getByTestId('machine-knife-format-dxf').click();
      await expect(page.getByTestId('machine-controller-row')).toBeHidden();
      await expect(page.getByTestId('machine-knife-offset-row')).toBeHidden();
      await expect(page.getByTestId('machine-knife-swivel-row')).toBeHidden();
      await expect(page.getByTestId('machine-knife-z-row')).toBeHidden();
      await expect(page.getByTestId('machine-order-row')).toBeHidden();
      await expect(page.getByTestId('machine-layers-export-col')).toBeVisible();
      await expect(page.getByTestId('machine-file-name')).toHaveValue('untitled.dxf');
      await expect(page.getByTestId('machine-swivel-loop')).toHaveCount(0);

      const shot = testInfo.outputPath('svg-out-10-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-10-built.png', { path: shot, contentType: 'image/png' });

      // Export DXF and verify filename + R12 ASCII structure.
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('machine-export-apply').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('untitled.dxf');
      const dxfPath = testInfo.outputPath(download.suggestedFilename());
      await download.saveAs(dxfPath);
      const dxf = readFileSync(dxfPath, 'utf8');
      expect(dxf.startsWith('0\nSECTION\n')).toBe(true);
      expect(dxf).toContain('CIRCLE');
      expect(dxf).toContain('POLYLINE');
      expect(dxf.endsWith('EOF')).toBe(true);

      // Reopen, choose Laser, verify Format G-code | DXF, choose DXF, set Kerf 0.1, verify kerf preview.
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
      await page.getByTestId('machine-kind-laser').click();
      await expect(page.getByTestId('machine-laser-format-row')).toBeVisible();
      await expect(page.getByTestId('machine-laser-format-gcode')).toHaveText('G-code');
      await expect(page.getByTestId('machine-laser-format-dxf')).toHaveText('DXF');
      await page.getByTestId('machine-laser-format-dxf').click();
      await expect(page.getByTestId('machine-file-name')).toHaveValue('untitled.dxf');
      await page.getByTestId('machine-kerf').fill('0.1');
      await expect(page.getByTestId('machine-kerf-path').first()).toBeAttached();
    } finally {
      await driver.dispose();
    }
  });
});
