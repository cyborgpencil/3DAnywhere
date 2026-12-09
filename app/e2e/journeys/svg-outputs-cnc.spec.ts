import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('SVG outputs step 6: CNC router toolpaths (Carvera Air)', () => {
  test('plans Profile + Pocket toolpaths with tabs, previews stock & paths, and exports .nc G-code', async ({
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

      // Enter SVG Mode (Alt+4), open Layers, add Engrave layer, and move the selected circle to it.
      await page.keyboard.press('Alt+4');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
      await page.getByTestId('rail-svg-layers').click();
      await expect(page.getByTestId('sketch-layers-section')).toBeVisible();
      await expect(page.getByTestId('layers-selection-target')).toBeEnabled();

      await page.getByTestId('layers-new-btn').click();
      const docWithLayer = await harness.readDocument();
      const skBeforeMove = docWithLayer.nodes[docWithLayer.activeSketchId ?? ''];
      if (skBeforeMove?.kind !== 'sketch') throw new Error('Expected active sketch');
      const cutLayer = skBeforeMove.layers?.find((l) => l.name === 'Cut');
      const engraveLayer = skBeforeMove.layers?.find((l) => l.name === 'Engrave');
      expect(cutLayer).toBeDefined();
      expect(engraveLayer).toBeDefined();
      if (!cutLayer || !engraveLayer) return;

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

      // Open Files > Export for machine…
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();

      await expect(page.getByTestId('machine-kind-row').locator('button')).toHaveCount(4);
      await page.getByTestId('machine-kind-cnc-router').click();
      await expect(page.getByTestId('machine-kind-cnc-router')).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // Profile shows Carvera Air; Cut defaults to profile-outside 6.2; Engrave defaults to engrave 0.3.
      await expect(page.getByTestId('machine-cnc-profile')).toHaveValue('carvera-air');
      await expect(page.getByTestId('machine-cnc-profile').locator('option:checked')).toHaveText(
        'Carvera Air',
      );
      await expect(page.getByTestId(`machine-cnc-op-${cutLayer.id}`)).toHaveValue(
        'profile-outside',
      );
      await expect(page.getByTestId(`machine-cnc-depth-${cutLayer.id}`)).toHaveValue('6.2');
      await expect(page.getByTestId(`machine-cnc-op-${engraveLayer.id}`)).toHaveValue('engrave');
      await expect(page.getByTestId(`machine-cnc-depth-${engraveLayer.id}`)).toHaveValue('0.3');

      // Set Engrave layer to Pocket, depth 2, tool T1.
      await page.getByTestId(`machine-cnc-op-${engraveLayer.id}`).selectOption('pocket');
      await page.getByTestId(`machine-cnc-depth-${engraveLayer.id}`).fill('2');
      await page.getByTestId(`machine-cnc-tool-${engraveLayer.id}`).selectOption('t1');

      await expect(page.getByTestId('machine-simulate')).toBeVisible();
      await expect(page.getByTestId('machine-simulate')).toBeEnabled();

      const shot = testInfo.outputPath('svg-out-05-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-05-built.png', { path: shot, contentType: 'image/png' });

      // Assert preview shows stock, turquoise paths, and exactly 4 tab markers.
      await expect(page.getByTestId('machine-cnc-stock')).toBeVisible();
      const firstPath = page.getByTestId('machine-cnc-path').first();
      await expect(firstPath).toBeVisible();
      await expect(firstPath).toHaveAttribute('stroke', '#2ec4c6');
      await expect(page.getByTestId('machine-cnc-tab')).toHaveCount(4);

      // Export and verify untitled.nc contents.
      const downloadPromise = page.waitForEvent('download');
      await page.getByTestId('machine-export-apply').click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe('untitled.nc');
      const ncPath = testInfo.outputPath(download.suggestedFilename());
      await download.saveAs(ncPath);
      const nc = readFileSync(ncPath, 'utf8');

      expect(nc).toContain('G21');
      expect(nc).toContain('M6 T1');
      expect(nc).toContain('M3 S12000');
      expect(nc.trim().endsWith('M30')).toBe(true);
      expect(nc).not.toMatch(/\bG41\b/);
      expect(nc).not.toMatch(/\bG2\b/);

      const zMatches = [...nc.matchAll(/Z(-?[\d.]+)/g)].map((m) => Number(m[1]));
      expect(zMatches.length).toBeGreaterThan(0);
      expect(Math.min(...zMatches)).toBeCloseTo(-6.2, 3);
      expect(nc).toMatch(/^G1 Z-5\.200(?:\s+F\d+)?$/m);

      // Reopen Export for machine, switch Tabs Off, and assert 0 tab markers.
      await page.getByTestId('bottom-files').click();
      await page.getByTestId('files-export-machine').click();
      await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
      await page.getByTestId('machine-cnc-tabs-off').click();
      await expect(page.getByTestId('machine-cnc-tab')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
