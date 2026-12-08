import { expect, test } from '@playwright/test';
import { getSketchNode } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

test.describe('3d-view.constrain journey', () => {
  test('applies geometric constraint, toggles constraint icons, and deletes from canvas icon across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // 1. Draw two lines: horizontal base line (0,0)-(40,0) and tilted line (0,20)-(40,32).
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      await driver.tap({ dx: 0, dy: -80 });
      await driver.tap({ dx: 160, dy: -128 });
      await page.getByTestId('tool-popup-apply').click();

      // 2. Left-rail constraint icons toggle starts ON; toggle OFF hides icons.
      await page.getByTestId('rail-tool-sketch.line').click();
      await expect(page.getByTestId('rail-show-constraints')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await page.getByTestId('rail-show-constraints').click();
      await expect(page.getByTestId('rail-show-constraints')).toHaveAttribute(
        'aria-pressed',
        'false',
      );

      // 3. Activate Constrain tool -> icons are always shown while Constrain is on.
      await page.getByTestId('rail-tool-3d-view.constrain').click();
      await expect(page.getByTestId('rail-show-constraints')).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // Pick both lines -> Parallel/Perpendicular/Equal enabled; Concentric/Tangent disabled (greyed).
      // Pick off the midpoints: the base line's auto Horizontal glyph sits at its middle.
      await driver.tap({ dx: 40, dy: 0 });
      await driver.tap({ dx: 40, dy: -92 });
      await expect(page.getByTestId('constrain-type-parallel')).toBeEnabled();
      await expect(page.getByTestId('constrain-type-perpendicular')).toBeEnabled();
      await expect(page.getByTestId('constrain-type-concentric')).toBeDisabled();
      await expect(page.getByTestId('constrain-type-tangent')).toBeDisabled();

      // Apply Parallel -> solver aligns the two lines!
      await page.getByTestId('constrain-type-parallel').click();
      await page.getByTestId('tool-popup-apply').click();

      const afterParallel = await harness.readDocument();
      const sketch = getSketchNode(afterParallel, afterParallel.activeSketchId ?? '');
      const parallelCon = Object.values(sketch?.constraints ?? {}).find(
        (c) => c.kind === 'parallel',
      );
      expect(parallelCon).toBeDefined();

      // Verify both lines now have parallel direction vectors (cross product ~ 0).
      const lines = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'line');
      expect(lines).toHaveLength(2);
      const getVec = (lineIdx: number) => {
        const line = lines[lineIdx];
        if (!line) return { dx: 0, dy: 0 };
        const a = sketch?.entities[line.startPointId];
        const b = sketch?.entities[line.endPointId];
        if (a?.kind !== 'point' || b?.kind !== 'point') return { dx: 0, dy: 0 };
        return { dx: b.xMm - a.xMm, dy: b.yMm - a.yMm };
      };
      const v0 = getVec(0);
      const v1 = getVec(1);
      const cross = Math.abs(v0.dx * v1.dy - v0.dy * v1.dx);
      expect(cross).toBeLessThan(0.5);

      // 4. Leave Constrain, turn icons ON, tap Parallel constraint icon, delete it, then undo!
      await page.getByTestId('rail-tool-3d-view.constrain').click();
      await page.getByTestId('rail-show-constraints').click();
      const iconBtn = page.getByTestId(`constraint-icon-${parallelCon?.id ?? ''}`);
      await expect(iconBtn).toBeVisible();
      await iconBtn.click();
      await expect(page.getByTestId('constraint-delete-bubble')).toHaveCount(0);
      // Hold the glyph to open Delete / Swap.
      await iconBtn.click({ delay: 600 });
      await expect(page.getByTestId('constraint-delete-bubble')).toBeVisible();
      await expect(page.getByTestId('constraint-swap-btn')).toContainText('Perpendicular');
      await page.getByTestId('constraint-delete-btn').click();

      const afterDelete = await harness.readDocument();
      const sketchAfterDelete = getSketchNode(afterDelete, afterDelete.activeSketchId ?? '');
      expect(sketchAfterDelete?.constraints[parallelCon?.id ?? '']).toBeUndefined();

      await page.getByTestId('rail-undo').click();
      const afterUndo = await harness.readDocument();
      const sketchAfterUndo = getSketchNode(afterUndo, afterUndo.activeSketchId ?? '');
      expect(sketchAfterUndo?.constraints[parallelCon?.id ?? '']).toBeDefined();
    } finally {
      await driver.dispose();
    }
  });
});
