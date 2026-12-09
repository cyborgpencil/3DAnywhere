import { expect, test } from '@playwright/test';
import { getSketchNode } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, enterNumericValue } from '../drivers';

test.describe('dimensions.dimension journey', () => {
  test('dimensions line, circle, arc, toggles lock, and swaps over-constrained driving size across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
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
      await enterNumericValue(page, driver.kind, '45', 'done');
      await page.getByTestId('tool-popup-apply').click();

      // 4. Dimension circle rim -> diameter only (Ø ...).
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await driver.tap({ dx: 244, dy: -100 });
      await expect(page.getByTestId('tool-popup')).toContainText('Circle');
      await page.getByTestId('tool-popup-apply').click();

      // 5. Dimension arc -> pick arc curve away from its 3 control nodes -> Show options appear.
      await page.getByTestId('rail-tool-dimensions.dimension').click();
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

      // 6. Over-constraint on top edge of rectangle (y=25, x=22.5 -> dx=90, dy=-100):
      // ✓ Apply greyed, no swap offer, ✗ Cancel drops it.
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await driver.tap({ dx: 90, dy: -100 });
      await expect(page.getByTestId('overconstraint-banner')).toBeVisible();
      await expect(page.getByTestId('overconstraint-swap-btn')).toHaveCount(0);
      await expect(page.getByTestId('tool-popup-apply')).toBeDisabled();
      await page.getByTestId('tool-popup-cancel').click();
      await expect(page.getByTestId('overconstraint-banner')).toHaveCount(0);

      // 7. Tap the lock on the bottom dimension to unlock it (dim-02).
      await page.getByTestId('rail-select').click();
      await page.getByTestId(`dim-label-lock-${lenDim?.id ?? ''}`).click();
      const afterUnlock = await harness.readDocument();
      const unlockSketch = getSketchNode(afterUnlock, afterUnlock.activeSketchId ?? '');
      expect(unlockSketch?.dimensions[lenDim?.id ?? '']?.locked).toBe(false);

      // 8. Dimensions stay visible while editing, follow the 3D camera, and hide after Finish unless toggled.
      const labels = page.locator(
        '[data-testid^="dim-label-"]:not([data-testid*="-val-"]):not([data-testid*="-lock-"])',
      );
      await expect(labels).not.toHaveCount(0);
      const firstLabel = labels.first();
      const beforeOrbit = await firstLabel.boundingBox();
      if (!beforeOrbit) {
        throw new Error('dimension label had no box');
      }

      await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(labels).not.toHaveCount(0);
      const afterOrbit = await firstLabel.boundingBox();
      if (!afterOrbit) {
        throw new Error('dimension label disappeared while still editing');
      }
      const moved =
        Math.abs(afterOrbit.x - beforeOrbit.x) > 2 || Math.abs(afterOrbit.y - beforeOrbit.y) > 2;
      expect(moved).toBe(true);

      await page.getByTestId('mode-dropdown').click();

      await page.getByTestId('mode-part').click();
      await expect(labels).toHaveCount(0);

      await page.getByTestId('rail-show').click();
      const dimItem = page.getByTestId('show-sketch-dimensions');
      await expect(dimItem).toBeVisible();
      await expect(dimItem).toHaveAttribute('aria-checked', 'false');
      await dimItem.click();
      await expect(dimItem).toHaveAttribute('aria-checked', 'true');
      await expect(labels).not.toHaveCount(0);

      await dimItem.click();
      await expect(dimItem).toHaveAttribute('aria-checked', 'false');
      await expect(labels).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
