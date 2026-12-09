import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

function pointToSegmentDistMm(
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return Math.hypot(cx - x1, cy - y1);
  const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / lenSq));
  return Math.hypot(cx - (x1 + t * dx), cy - (y1 + t * dy));
}

test.describe('SVG outputs step 3: Hatch fill', () => {
  test('opens Modify > Hatch fill, previews hatch clipped around an inner circle, applies, and undoes in one step', async ({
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

      // Draw an 80 x 50 mm rectangle centered at origin (x: -40..40, y: -25..25 mm).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -160, dy: 100 });
      await driver.tap({ dx: 160, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();

      // Draw a Ø 20 mm circle centered at origin (center 0,0, rim 10,0 mm = dx 40).
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 40, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      const docBefore = await harness.readDocument();
      const sketchBefore = docBefore.nodes[docBefore.activeSketchId ?? ''];
      if (sketchBefore?.kind !== 'sketch') throw new Error('Expected active sketch');
      const baselineEntityIds = new Set(Object.keys(sketchBefore.entities));
      const baselineLineCount = Object.values(sketchBefore.entities).filter(
        (e) => e.kind === 'line',
      ).length;
      expect(baselineLineCount).toBe(4);

      // Sketch Modify holds CAD tools only; SVG Mode (Alt+4) hosts Hatch fill.
      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      await expect(page.getByTestId('modify-flyout').getByRole('menuitem')).toHaveCount(3);
      await expect(page.getByTestId('modify-hatch')).toHaveCount(0);
      await page.keyboard.press('Escape');

      await page.keyboard.press('Alt+4');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
      await expect(page.getByTestId('rail-svg-hatch')).toBeEnabled();
      await page.getByTestId('rail-svg-hatch').click();

      await expect(page.getByTestId('hatch-panel')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText(
        'Hatch fill · click a closed region · Enter applies',
      );
      await expect(page.getByTestId('hatch-subtitle')).toHaveText('0 regions');
      await expect(page.getByTestId('hatch-apply')).toBeDisabled();

      // Hover and click the region between the rectangle and the inner circle (x = 25, y = 0 mm).
      await driver.hover({ dx: 100, dy: 0 });
      await expect(page.locator('[data-testid^="hatch-region-"][data-hovered="true"]')).toHaveCount(
        1,
      );
      await driver.tap({ dx: 100, dy: 0 });

      await expect(page.getByTestId('hatch-subtitle')).toHaveText('1 region · Cut');
      await expect(page.getByTestId('hatch-preview-lines')).toBeAttached();
      const initialPreviewCount = Number(
        await page.getByTestId('hatch-preview-lines').getAttribute('data-segment-count'),
      );
      expect(initialPreviewCount).toBeGreaterThan(20);

      // Set spacing to 2 mm and verify live preview updates.
      await page.getByTestId('hatch-spacing-field').click();
      await page.keyboard.type('2');
      await expect
        .poll(async () =>
          Number(await page.getByTestId('hatch-preview-lines').getAttribute('data-segment-count')),
        )
        .toBeLessThan(initialPreviewCount);

      const shot = testInfo.outputPath('svg-out-03-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-03-built.png', { path: shot, contentType: 'image/png' });

      // Press Enter to apply and close.
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('hatch-panel')).toBeHidden();

      const docAfter = await harness.readDocument();
      const sketchAfter = docAfter.nodes[docAfter.activeSketchId ?? ''];
      if (sketchAfter?.kind !== 'sketch') throw new Error('Expected active sketch after hatch');
      const addedLines = Object.values(sketchAfter.entities).filter(
        (e) => e.kind === 'line' && !baselineEntityIds.has(e.id),
      );
      expect(addedLines.length).toBeGreaterThan(10);

      for (const line of addedLines) {
        if (line.kind !== 'line') continue;
        const p1 = sketchAfter.entities[line.startPointId];
        const p2 = sketchAfter.entities[line.endPointId];
        if (p1?.kind !== 'point' || p2?.kind !== 'point') {
          throw new Error('Hatch line endpoint missing');
        }
        const dist = pointToSegmentDistMm(0, 0, p1.xMm, p1.yMm, p2.xMm, p2.yMm);
        expect(dist).toBeGreaterThanOrEqual(10 - 0.15);
      }

      // Single Ctrl+Z removes all added hatch entities.
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          if (sk?.kind !== 'sketch') return -1;
          return Object.keys(sk.entities).length;
        })
        .toBe(baselineEntityIds.size);
    } finally {
      await driver.dispose();
    }
  });
});
