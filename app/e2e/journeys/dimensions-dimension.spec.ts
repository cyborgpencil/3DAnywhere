import { expect, test } from '@playwright/test';
import { getSketchNode } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import { gotoApp, createHarnessClient, createInputDriver, enterNumericValue } from '../drivers';
import { pickSelectModeIfShown } from '../drivers/selectOptions';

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

  test('projects circular boss face as a reference circle and drives a 6 mm point-to-rim hole distance', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse OCCT face journey.');
    test.setTimeout(540_000);

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();

      // 1. Sketch a 30 mm diameter disc (r = 15 mm = 60 px at 4 px/mm) and extrude 10 mm.
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 60, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: 480_000,
      });
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

      await expect
        .poll(
          async () => {
            const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
            return shapes.length > 0 ? Math.max(...shapes.map((s) => s.boundingBoxMm.max.z)) : 0;
          },
          { timeout: 60_000 },
        )
        .toBeGreaterThanOrEqual(9.5);

      const bossState = await harness.readHarnessState();
      const bossShape = bossState.model?.shapes[0];
      const bossVol = bossShape?.volumeMm3 ?? 0;
      const topZ = bossShape?.boundingBoxMm.max.z ?? 10;
      expect(bossVol).toBeGreaterThan(6000);

      // 2. Select circular boss top face and open a sketch on it (press S -> new-sketch-use-face path).
      await pickSelectModeIfShown(page, 'face');
      const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
      if (!canvasBox) throw new Error('world-view-canvas missing boundingBox');
      const topFacePt = projectWorldToScreen({ x: 0, y: 0, z: topZ }, bossState.camera, {
        width: canvasBox.width,
        height: canvasBox.height,
      });
      await page.mouse.click(canvasBox.x + topFacePt.x, canvasBox.y + topFacePt.y);

      await page.getByTestId('bottom-tab-add').click();
      await expect(page.getByTestId('new-sketch-use-face')).toBeEnabled();
      await page.getByTestId('new-sketch-use-face').click();
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /Extrude 1/,
      );
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      // Wait for lookAtActiveSketch camera animation to settle before projecting sketch points.
      await page.waitForTimeout(350);

      // Assert circular top face projected as 1 reference circle (Ø30) + center point and 0 ref lines.
      const faceDoc = await harness.readDocument();
      const faceSketch = getSketchNode(faceDoc, faceDoc.activeSketchId ?? '');
      const faceEntities = Object.values(faceSketch?.entities ?? {});
      const refCircles = faceEntities.filter((e) => e.kind === 'circle' && e.reference === true);
      const refLines = faceEntities.filter((e) => e.kind === 'line' && e.reference === true);
      expect(refCircles).toHaveLength(1);
      expect(refLines).toHaveLength(0);
      const refCircle = refCircles[0];
      if (refCircle?.kind !== 'circle') throw new Error('expected reference circle');
      expect(refCircle.diameterMm).toBeCloseTo(30, 1);
      const refCenter = faceSketch?.entities[refCircle.centerPointId];
      if (refCenter?.kind !== 'point') throw new Error('expected reference circle center');

      // 3. Draw a 4.5 mm hole circle inside the disc (center near x=+7, y=0) and drive its center 6 mm from the rim.
      const sketchState = await harness.readHarnessState();
      const viewport = { width: canvasBox.width, height: canvasBox.height };
      const holeCenterScreen = projectWorldToScreen(
        { x: refCenter.xMm + 7, y: refCenter.yMm, z: topZ },
        sketchState.camera,
        viewport,
      );
      const holeRimScreen = projectWorldToScreen(
        { x: refCenter.xMm + 9.25, y: refCenter.yMm, z: topZ },
        sketchState.camera,
        viewport,
      );
      const discRimScreen = projectWorldToScreen(
        { x: refCenter.xMm + refCircle.diameterMm / 2, y: refCenter.yMm, z: topZ },
        sketchState.camera,
        viewport,
      );

      await page.getByTestId('rail-tool-sketch.circle').click();
      await page.mouse.click(canvasBox.x + holeCenterScreen.x, canvasBox.y + holeCenterScreen.y);
      await page.mouse.click(canvasBox.x + holeRimScreen.x, canvasBox.y + holeRimScreen.y);
      await page.getByTestId('tool-popup-apply').click();

      await harness.waitForSolverReady();
      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await page.mouse.click(canvasBox.x + holeCenterScreen.x, canvasBox.y + holeCenterScreen.y);
      await page.mouse.click(canvasBox.x + discRimScreen.x, canvasBox.y + discRimScreen.y);
      await expect(page.getByTestId('popup-field-value')).toBeVisible();
      await page.getByTestId('popup-field-value').click();
      await enterNumericValue(page, driver.kind, '6', 'done');
      await page.getByTestId('tool-popup-apply').click();

      const solvedDoc = await harness.readDocument();
      const solvedSketch = getSketchNode(solvedDoc, solvedDoc.activeSketchId ?? '');
      const dims = Object.values(solvedSketch?.dimensions ?? {});
      expect(
        dims.some((d) => d.kind === 'distance' && d.locked && Math.abs(d.value - 6) < 1e-3),
      ).toBe(true);
      const holeCircle = Object.values(solvedSketch?.entities ?? {}).find(
        (e) => e.kind === 'circle' && e.reference !== true,
      );
      if (holeCircle?.kind !== 'circle') throw new Error('expected user hole circle');
      const holeCenter = solvedSketch?.entities[holeCircle.centerPointId];
      if (holeCenter?.kind !== 'point') throw new Error('expected hole center point');
      const radialDist = Math.hypot(holeCenter.xMm - refCenter.xMm, holeCenter.yMm - refCenter.yMm);
      expect(radialDist).toBeCloseTo(refCircle.diameterMm / 2 - 6, 1);

      // 4. Cut the hole through the boss and confirm solid volume decreased cleanly.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-op-cut').click();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

      await expect
        .poll(
          async () => {
            const shapes = (await harness.readHarnessState()).model?.shapes ?? [];
            const cutVol = shapes[0]?.volumeMm3 ?? 0;
            return shapes.length === 1 && cutVol > 0 && cutVol < bossVol - 50;
          },
          { timeout: 60_000 },
        )
        .toBe(true);
    } finally {
      await driver.dispose();
    }
  });
});
