import { expect, test } from '@playwright/test';
import { getSketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('dimensions.dimension journey', () => {
  test('dimensions line, circle, arc, toggles lock, and swaps over-constrained driving size across drivers', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // 1. Draw a freehand rectangle (no typed sizes -> NO auto dimensions).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();
      const afterRect = await harness.readDocument();
      const rectSketch = getSketchNode(afterRect, afterRect.activeSketchId ?? '');
      expect(Object.keys(rectSketch?.dimensions ?? {})).toHaveLength(0);

      // 2. Draw an untyped circle at (55, 25) mm and untyped arc above it.
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 220, dy: -100 });
      await driver.tap({ dx: 244, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.arc').click();
      await driver.tap({ dx: 20, dy: -160 });
      await driver.tap({ dx: 140, dy: -160 });
      await driver.tap({ dx: 80, dy: -192 });
      await page.getByTestId('tool-popup-apply').click();

      // 3. Activate Dimension tool, dimension bottom rect edge and type 45 -> locks & solves!
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await driver.tap({ dx: 80, dy: 0 });
      await page.getByTestId('popup-field-value').click();
      await page.getByTestId('numpad-key-4').click();
      await page.getByTestId('numpad-key-5').click();
      await page.getByTestId('numpad-done').click();
      await page.getByTestId('tool-popup-apply').click();

      // 4. Dimension circle rim -> diameter only (Ø ...).
      await driver.tap({ dx: 244, dy: -100 });
      await expect(page.getByTestId('tool-popup')).toContainText('Circle');
      await page.getByTestId('tool-popup-apply').click();

      // 5. Dimension arc -> pick arc curve away from its 3 control nodes -> Show options appear.
      await driver.tap({ dx: 48, dy: -185 });
      await expect(page.getByTestId('popup-option-arcShow-both')).toBeVisible();
      await expect(page.getByTestId('popup-option-arcShow-radius')).toBeVisible();
      await expect(page.getByTestId('popup-option-arcShow-angle')).toBeVisible();
      await page.getByTestId('tool-popup-apply').click();

      const afterDims = await harness.readDocument();
      const dimSketch = getSketchNode(afterDims, afterDims.activeSketchId ?? '');
      const dims = Object.values(dimSketch?.dimensions ?? {});
      const lenDim = dims.find((d) => d.kind === 'length');
      const diaDim = dims.find((d) => d.kind === 'diameter');
      const radDim = dims.find((d) => d.kind === 'radius');
      const angDim = dims.find((d) => d.kind === 'angle');
      expect(lenDim?.value).toBeCloseTo(45, 1);
      expect(diaDim).toBeDefined();
      expect(radDim).toBeDefined();
      expect(angDim).toBeDefined();

      // 6. Over-constraint swap on top edge of rectangle (y=25, x=22.5 -> dx=90, dy=-100).
      await driver.tap({ dx: 90, dy: -100 });
      await expect(page.getByTestId('overconstraint-banner')).toBeVisible();
      await page.getByTestId('overconstraint-swap-btn').click();

      const afterSwap = await harness.readDocument();
      const swapSketch = getSketchNode(afterSwap, afterSwap.activeSketchId ?? '');
      expect(swapSketch?.dimensions[lenDim?.id ?? '']?.locked).toBe(false);

      // 7. Tap lock icon on the old bottom dimension to toggle back/forth (dim-02).
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      const topLocked = Object.values(swapSketch?.dimensions ?? {}).find(
        (d) => d.kind === 'length' && d.locked,
      );
      expect(topLocked).toBeDefined();
      await page.getByTestId(`dim-label-lock-${topLocked?.id ?? ''}`).click();
      const afterUnlock = await harness.readDocument();
      const unlockSketch = getSketchNode(afterUnlock, afterUnlock.activeSketchId ?? '');
      expect(unlockSketch?.dimensions[topLocked?.id ?? '']?.locked).toBe(false);
    } finally {
      await driver.dispose();
    }
  });
});
