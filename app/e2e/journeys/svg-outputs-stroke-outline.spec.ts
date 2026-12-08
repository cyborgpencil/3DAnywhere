import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('SVG outputs step 3: Stroke to outline', () => {
  test('opens Modify > Stroke to outline, previews outline, applies closed line loops, undoes in one step, and discards on Esc', async ({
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

      // Draw an open path of two lines on the left side: (-40, 20) -> (0, 20) -> (0, -20) mm.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -160, dy: -80 });
      await driver.tap({ dx: 0, dy: -80 });
      await driver.tap({ dx: 0, dy: 80 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      // Draw a Ø 20 mm circle at (35, 0) mm (dx 140, rim dx 180).
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 140, dy: 0 });
      await driver.tap({ dx: 180, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.keyboard.press('Escape');

      const docBefore = await harness.readDocument();
      const sketchBefore = docBefore.nodes[docBefore.activeSketchId ?? ''];
      if (sketchBefore?.kind !== 'sketch') throw new Error('Expected active sketch');
      const baselineEntityIds = new Set(Object.keys(sketchBefore.entities));

      // Open Modify flyout (Offset + Trim + Mirror + Hatch fill + Stroke to outline + Combine regions) and click Stroke to outline.
      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      await expect(page.getByTestId('modify-flyout').getByRole('menuitem')).toHaveCount(6);
      await expect(page.getByTestId('modify-stroke-outline')).toHaveText('Stroke to outline');
      await page.getByTestId('modify-stroke-outline').click();

      await expect(page.getByTestId('stroke-outline-panel')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText(
        'Stroke to outline · click a line or path · Enter applies',
      );
      await expect(page.getByTestId('stroke-outline-subtitle')).toHaveText('0 paths');
      await expect(page.getByTestId('stroke-outline-apply')).toBeDisabled();

      // Hover and click the open two-line path on its horizontal leg (-20, 20 mm -> dx -80, dy -80).
      await driver.hover({ dx: -80, dy: -80 });
      await expect(
        page.locator('[data-testid^="stroke-outline-chain-"][data-hovered="true"]'),
      ).toHaveCount(1);
      await driver.tap({ dx: -80, dy: -80 });

      await expect(page.getByTestId('stroke-outline-subtitle')).toHaveText('1 path · Cut');
      await expect(page.getByTestId('stroke-outline-preview')).toBeAttached();
      await expect(page.getByTestId('stroke-outline-preview')).toHaveAttribute(
        'data-loop-count',
        '1',
      );
      const initialSegCount = Number(
        await page.getByTestId('stroke-outline-preview').getAttribute('data-segment-count'),
      );
      expect(initialSegCount).toBeGreaterThan(3);

      // Set width to 2 mm and verify live preview updates.
      await page.getByTestId('stroke-outline-width-field').click();
      await page.keyboard.type('2');
      await expect(page.getByTestId('stroke-outline-width-field').locator('input')).toHaveValue(
        '2',
      );
      await expect(page.getByTestId('stroke-outline-preview')).toBeAttached();

      const shot = testInfo.outputPath('svg-out-07-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-07-built.png', { path: shot, contentType: 'image/png' });

      // Press Enter to apply and close.
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('stroke-outline-panel')).toBeHidden();

      const docAfter = await harness.readDocument();
      const sketchAfter = docAfter.nodes[docAfter.activeSketchId ?? ''];
      if (sketchAfter?.kind !== 'sketch') {
        throw new Error('Expected active sketch after Stroke to outline');
      }
      const addedLines = Object.values(sketchAfter.entities).filter(
        (e) => e.kind === 'line' && !baselineEntityIds.has(e.id),
      );
      expect(addedLines.length).toBeGreaterThan(3);

      // Verify added lines form closed loop(s) (each new endpoint has degree 2).
      const deg = new Map<string, number>();
      for (const line of addedLines) {
        if (line.kind !== 'line') continue;
        deg.set(line.startPointId, (deg.get(line.startPointId) ?? 0) + 1);
        deg.set(line.endPointId, (deg.get(line.endPointId) ?? 0) + 1);
      }
      expect(deg.size).toBe(addedLines.length);
      expect([...deg.values()].every((count) => count === 2)).toBe(true);

      // Single Ctrl+Z removes all added outline entities.
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          if (sk?.kind !== 'sketch') return -1;
          return Object.keys(sk.entities).length;
        })
        .toBe(baselineEntityIds.size);

      // Reopen, pick the circle (ring = 2 loops), then press Escape and assert discard.
      await page.getByTestId('rail-modify').click();
      await page.getByTestId('modify-stroke-outline').click();
      await expect(page.getByTestId('stroke-outline-panel')).toBeVisible();
      await driver.tap({ dx: 180, dy: 0 });
      await expect(page.getByTestId('stroke-outline-preview')).toHaveAttribute(
        'data-loop-count',
        '2',
      );
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('stroke-outline-panel')).toBeHidden();

      const docAfterEsc = await harness.readDocument();
      const sketchAfterEsc = docAfterEsc.nodes[docAfterEsc.activeSketchId ?? ''];
      if (sketchAfterEsc?.kind !== 'sketch') throw new Error('Expected active sketch after Esc');
      expect(Object.keys(sketchAfterEsc.entities).length).toBe(baselineEntityIds.size);
    } finally {
      await driver.dispose();
    }
  });
});
