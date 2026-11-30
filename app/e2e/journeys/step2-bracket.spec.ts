import { expect, test } from '@playwright/test';
import { getSketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('Step 2 bracket journey (fully constrain, edit dimension, over-constraint)', () => {
  test('draws a bracket, constrains to DOF 0, edits driving width, and handles over-constraint across all input drivers', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // 1. Draw outer bracket rectangle 50 x 35 mm (auto-locks W=50, H=35 + 4 H/V constraints).
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 200, dy: -140 });
      await page.getByTestId('popup-field-width').click();
      await page.getByTestId('numpad-key-5').click();
      await page.getByTestId('numpad-key-0').click();
      await page.getByTestId('numpad-next').click();
      await page.getByTestId('numpad-key-3').click();
      await page.getByTestId('numpad-key-5').click();
      await page.getByTestId('numpad-done').click();
      await page.getByTestId('tool-popup-apply').click();

      // 2. Draw mounting hole circle Ø 10 mm at (20, 20) mm (auto-locks Ø 10.00).
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 80, dy: -80 });
      await driver.tap({ dx: 100, dy: -80 });
      await page.getByTestId('popup-field-diameter').click();
      await page.getByTestId('numpad-key-1').click();
      await page.getByTestId('numpad-key-0').click();
      await page.getByTestId('numpad-done').click();
      await page.getByTestId('tool-popup-apply').click();

      // 3. Constrain -> Fix bottom-left corner p0 at (0, 0).
      await page.getByTestId('rail-tool-3d-view.constrain').click();
      await driver.tap({ dx: 0, dy: 0 });
      await expect(page.getByTestId('constrain-type-fix')).toBeEnabled();
      await expect(page.getByTestId('constrain-type-parallel')).toBeDisabled();
      await page.getByTestId('constrain-type-fix').click();
      await page.getByTestId('tool-popup-apply').click();

      // 4. Dimension -> locate hole center (20, 20) from left edge (x=0) and bottom edge (y=0).
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await driver.tap({ dx: 80, dy: -80 });
      await driver.tap({ dx: 0, dy: -80 });
      await driver.tap({ dx: 40, dy: -116 });
      await page.getByTestId('popup-field-value').click();
      await page.getByTestId('numpad-key-1').click();
      await page.getByTestId('numpad-key-8').click();
      await page.getByTestId('numpad-done').click();
      await page.getByTestId('tool-popup-apply').click();

      // Dimension stays active after Apply -> pick moved hole center (18, 20) and bottom edge.
      await driver.tap({ dx: 72, dy: -80 });
      await driver.tap({ dx: 140, dy: 0 });
      await driver.tap({ dx: 120, dy: -40 });
      await page.getByTestId('popup-field-value').click();
      await page.getByTestId('numpad-key-1').click();
      await page.getByTestId('numpad-key-8').click();
      await page.getByTestId('numpad-done').click();
      await page.getByTestId('tool-popup-apply').click();

      // Leave Dimension tool -> bracket must be fully constrained (DOF === 0).
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      const constrainedState = await harness.readHarnessState();
      expect(constrainedState.solver?.ready).toBe(true);
      expect(constrainedState.solver?.dof).toBe(0);
      expect(constrainedState.solver?.status).toBe('solved');

      // 5. Edit later (dim-11): tap 50.00 value -> type 65 on app number pad -> geometry solves!
      await page.locator('[data-testid^="dim-label-val-"]', { hasText: '50.00' }).first().click();
      await expect(page.getByTestId('number-pad')).toBeVisible();
      await page.getByTestId('numpad-key-6').click();
      await page.getByTestId('numpad-key-5').click();
      await page.getByTestId('tool-popup-apply').click();

      const afterEditDoc = await harness.readDocument();
      const sketchAfterEdit = getSketchNode(afterEditDoc, afterEditDoc.activeSketchId ?? '');
      expect(sketchAfterEdit).toBeDefined();
      const ptsAfterEdit = Object.values(sketchAfterEdit?.entities ?? {}).filter(
        (e) => e.kind === 'point',
      );
      const maxX = Math.max(...ptsAfterEdit.map((p) => p.xMm));
      expect(maxX).toBeCloseTo(65, 1);
      const afterEditState = await harness.readHarnessState();
      expect(afterEditState.solver?.dof).toBe(0);
      expect(afterEditState.solver?.status).toBe('solved');

      // 6. Over-constraint flow (dim-09 / dim-10): dimension top edge (y=35, x=32.5).
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await driver.tap({ dx: 130, dy: -140 });
      await expect(page.getByTestId('overconstraint-banner')).toBeVisible();
      await expect(page.getByTestId('overconstraint-banner')).toContainText('65.00');
      await expect(page.getByTestId('overconstraint-swap-btn')).toHaveCount(0);

      // ✓ Apply is greyed while the size conflicts; ✗ Cancel drops it (sketch never over-constrained).
      await expect(page.getByTestId('tool-popup-apply')).toBeDisabled();
      await page.getByTestId('tool-popup-cancel').click();
      await expect(page.getByTestId('overconstraint-banner')).toHaveCount(0);
      const finalDoc = await harness.readDocument();
      const finalSketch = getSketchNode(finalDoc, finalDoc.activeSketchId ?? '');
      const refDims = Object.values(finalSketch?.dimensions ?? {}).filter((d) => d.reference);
      expect(refDims).toHaveLength(0);

      const finalState = await harness.readHarnessState();
      expect(finalState.solver?.dof).toBe(0);
      expect(finalState.solver?.conflictsCount).toBe(0);
      expect(finalState.solver?.status).toBe('solved');

      // Deterministic bracket structure across desktop-mouse, inner-screen-touch, and inner-screen-pen.
      const finalCircles = Object.values(finalSketch?.entities ?? {}).filter(
        (e) => e.kind === 'circle',
      );
      expect(finalCircles).toHaveLength(1);
      expect(finalCircles[0]?.diameterMm).toBeCloseTo(10, 1);
      const holeCenter = finalCircles[0]
        ? finalSketch?.entities[finalCircles[0].centerPointId]
        : undefined;
      expect(holeCenter?.kind).toBe('point');
      if (holeCenter?.kind === 'point') {
        expect(holeCenter.xMm).toBeCloseTo(18, 1);
        expect(holeCenter.yMm).toBeCloseTo(18, 1);
      }
      expect(Object.keys(finalSketch?.constraints ?? {})).toHaveLength(5);
      expect(Object.keys(finalSketch?.dimensions ?? {})).toHaveLength(5);
    } finally {
      await driver.dispose();
    }
  });
});
