import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('SVG outputs step 3: Combine regions', () => {
  test('opens Modify > Combine regions, picks two overlapping rectangles, previews Union/Subtract, applies on Enter, undoes in one step, and discards on Esc', async ({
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

      // Draw Rect 1: (-50, -20) to (0, 20) mm -> dx -200..0, dy 80..-80.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -200, dy: 80 });
      await driver.tap({ dx: 0, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      // Draw overlapping Rect 2: (-20, -10) to (30, 30) mm -> dx -80..120, dy 40..-120.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -80, dy: 40 });
      await driver.tap({ dx: 120, dy: -120 });
      await page.getByTestId('tool-popup-apply').click();

      const docBefore = await harness.readDocument();
      const sketchBefore = docBefore.nodes[docBefore.activeSketchId ?? ''];
      if (sketchBefore?.kind !== 'sketch') throw new Error('Expected active sketch');
      const baselineEntityIds = new Set(Object.keys(sketchBefore.entities));

      // Enter SVG Mode (Alt+4) and open Combine regions on the SVG left rail.
      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-combine-regions')).toHaveCount(0);
      await page.keyboard.press('Escape');

      await page.keyboard.press('Alt+4');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
      await expect(page.getByTestId('rail-svg-combine-regions')).toBeEnabled();
      await page.getByTestId('rail-svg-combine-regions').click();

      await expect(page.getByTestId('combine-regions-panel')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText(
        'Combine regions · click closed regions · Enter applies',
      );
      await expect(page.getByTestId('combine-regions-subtitle')).toHaveText('0 regions');
      await expect(page.getByTestId('combine-regions-apply')).toBeDisabled();

      // Hover and click Rect 1 interior (-35, 0 mm -> dx -140, dy 0).
      await driver.hover({ dx: -140, dy: 0 });
      await expect(
        page.locator('[data-testid^="combine-region-"][data-hovered="true"]'),
      ).toHaveCount(1);
      await driver.tap({ dx: -140, dy: 0 });

      await expect(page.getByTestId('combine-regions-subtitle')).toHaveText('1 region');
      await expect(page.getByTestId('combine-region-badge-1')).toBeAttached();
      await expect(page.getByTestId('combine-regions-apply')).toBeDisabled();

      // Click Rect 2 interior (15, 10 mm -> dx 60, dy -40).
      await driver.tap({ dx: 60, dy: -40 });

      await expect(page.getByTestId('combine-regions-subtitle')).toHaveText('2 regions · Cut');
      await expect(page.getByTestId('combine-region-badge-1')).toBeAttached();
      await expect(page.getByTestId('combine-region-badge-2')).toBeAttached();
      await expect(page.getByTestId('combine-regions-preview')).toBeAttached();
      await expect(page.getByTestId('combine-regions-preview')).toHaveAttribute(
        'data-loop-count',
        '1',
      );
      await expect(page.getByTestId('combine-regions-preview')).toHaveAttribute(
        'data-segment-count',
        '8',
      );
      await expect(page.getByTestId('combine-regions-apply')).toBeEnabled();

      // Verify both numbered pick badges draw topmost above constraint glyphs and overlays.
      for (const badgeTestId of ['combine-region-badge-1', 'combine-region-badge-2']) {
        const badge = page.getByTestId(badgeTestId);
        const isTopmost = await badge.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const top = document.elementFromPoint(cx, cy);
          return top !== null && (top === el || el.contains(top));
        });
        expect(isTopmost).toBe(true);
      }

      // Switch Operation to Subtract and back to Union.
      await page.getByTestId('combine-op-subtract').click();
      await expect(page.getByTestId('combine-regions-preview')).toHaveAttribute(
        'data-segment-count',
        '6',
      );
      await page.getByTestId('combine-op-union').click();
      await expect(page.getByTestId('combine-regions-preview')).toHaveAttribute(
        'data-segment-count',
        '8',
      );

      const shot = testInfo.outputPath('svg-out-08-built.png');
      await page.screenshot({ path: shot });
      await testInfo.attach('svg-out-08-built.png', { path: shot, contentType: 'image/png' });

      // Press Enter to apply and close.
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('combine-regions-panel')).toBeHidden();

      const docAfter = await harness.readDocument();
      const sketchAfter = docAfter.nodes[docAfter.activeSketchId ?? ''];
      if (sketchAfter?.kind !== 'sketch') {
        throw new Error('Expected active sketch after Combine regions');
      }
      const addedLines = Object.values(sketchAfter.entities).filter(
        (e) => e.kind === 'line' && !baselineEntityIds.has(e.id),
      );
      expect(addedLines).toHaveLength(8);

      // Verify added lines form closed loop(s) (each new endpoint has degree 2).
      const deg = new Map<string, number>();
      for (const line of addedLines) {
        if (line.kind !== 'line') continue;
        deg.set(line.startPointId, (deg.get(line.startPointId) ?? 0) + 1);
        deg.set(line.endPointId, (deg.get(line.endPointId) ?? 0) + 1);
      }
      expect(deg.size).toBe(8);
      expect([...deg.values()].every((count) => count === 2)).toBe(true);

      // Single Ctrl+Z removes all added combined entities.
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          if (sk?.kind !== 'sketch') return -1;
          return Object.keys(sk.entities).length;
        })
        .toBe(baselineEntityIds.size);

      // Reopen via Command search, pick both regions, press Esc and assert discard.
      await page.keyboard.press('/');
      await expect(page.getByTestId('command-search-input')).toBeVisible();
      await page.getByTestId('command-search-input').fill('Combine regions');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('combine-regions-panel')).toBeVisible();

      await driver.tap({ dx: -140, dy: 0 });
      await driver.tap({ dx: 60, dy: -40 });
      await expect(page.getByTestId('combine-regions-preview')).toBeAttached();

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('combine-regions-panel')).toBeHidden();

      const docAfterEsc = await harness.readDocument();
      const sketchAfterEsc = docAfterEsc.nodes[docAfterEsc.activeSketchId ?? ''];
      if (sketchAfterEsc?.kind !== 'sketch') throw new Error('Expected active sketch after Esc');
      expect(Object.keys(sketchAfterEsc.entities).length).toBe(baselineEntityIds.size);
    } finally {
      await driver.dispose();
    }
  });
});
