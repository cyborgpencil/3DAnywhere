import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('SVG outputs step 1: sketch layers and Export for machine', () => {
  test('creates Engrave layer, moves inner circle to it, previews order, and exports GRBL laser G-code', async ({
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

      // Draw a 60 x 40 mm rectangle on the right half of the canvas (x: 10..70 mm, y: -20..20 mm).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 40, dy: 80 });
      await driver.tap({ dx: 280, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      // Draw a Ø 20 mm circle inside it (center 40,0 mm = dx 160, rim 50,0 mm = dx 200).
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 160, dy: 0 });
      await driver.tap({ dx: 200, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      // Leave Circle tool and select the circle by tapping its rim.
      await page.keyboard.press('Escape');
      await driver.tap({ dx: 200, dy: 0 });

      // Sketch Features hides SVG Layers; SVG Mode (Alt+4) hosts Layers & Export for machine.
      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('sketch-layers-section')).toHaveCount(0);
      await page.getByTestId('rail-features').click();

      await page.keyboard.press('Alt+4');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
      await page.getByTestId('rail-svg-layers').click();
      await expect(page.getByTestId('sketch-layers-section')).toBeVisible();
      await expect(page.getByTestId('layers-selection-target')).toBeEnabled();

      await page.getByTestId('layers-new-btn').click();
      const docWithLayer = await harness.readDocument();
      const skBeforeMove = docWithLayer.nodes[docWithLayer.activeSketchId ?? ''];
      if (skBeforeMove?.kind !== 'sketch') throw new Error('Expected active sketch');
      const engraveLayer = skBeforeMove.layers?.find((l) => l.name === 'Engrave');
      expect(engraveLayer).toBeDefined();
      if (!engraveLayer) return;

      await page.getByTestId('layers-selection-target').selectOption(engraveLayer.id);
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          if (sk?.kind !== 'sketch') return null;
          const cir = Object.values(sk.entities).find((e) => e.kind === 'circle');
          return cir?.layerId ?? null;
        })
        .toBe(engraveLayer.id);

      const shot1 = testInfo.outputPath('svg-out-01-built.png');
      await page.screenshot({ path: shot1 });
      await testInfo.attach('svg-out-01-built.png', { path: shot1, contentType: 'image/png' });

      // Open Files > Export for machine…
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();

      // Built machines (Laser, Pen plotter, Drag knife, CNC router) are shown.
      await expect(page.getByTestId('machine-kind-row').locator('button')).toHaveCount(4);
      await expect(page.getByTestId('machine-kind-laser')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('machine-ctrl-grbl')).toHaveAttribute('aria-pressed', 'true');

      // Cut order badges and travel lines are visible on canvas.
      await expect(page.getByTestId('machine-export-overlay')).toBeVisible();
      await expect(page.getByTestId('machine-order-badge-1')).toBeVisible();
      await expect(page.getByTestId('machine-order-badge-2')).toBeVisible();
      // A horizontal travel line has a zero-height box, so check it is drawn rather than visible.
      await expect(page.getByTestId('machine-travel-move').first()).toBeAttached();

      const shot2 = testInfo.outputPath('svg-out-02-built.png');
      await page.screenshot({ path: shot2 });
      await testInfo.attach('svg-out-02-built.png', { path: shot2, contentType: 'image/png' });

      // Export and assert downloaded G-code contents + persisted document settings.
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('machine-export-apply').click();
      const download = await downloadPromise;
      const gcodePath = testInfo.outputPath(download.suggestedFilename());
      await download.saveAs(gcodePath);
      const gcode = readFileSync(gcodePath, 'utf8');

      expect(gcode).toContain('G21');
      expect(gcode).toContain('G90');
      expect(gcode).toContain('M4');
      expect(gcode).toContain('M5');
      expect(gcode).toContain('M2');
      expect(gcode).toContain('F3000');
      expect(gcode).toContain('F600');
      // Inside-first: circle (G3) is emitted before the outer rectangle (X70).
      const g3Pos = gcode.indexOf('G3 ');
      const rectPos = gcode.indexOf('X70');
      expect(g3Pos).toBeGreaterThan(-1);
      expect(rectPos).toBeGreaterThan(g3Pos);

      await expect
        .poll(async () => (await harness.readDocument()).machineExport?.controller ?? null)
        .toBe('grbl');
    } finally {
      await driver.dispose();
    }
  });
});
