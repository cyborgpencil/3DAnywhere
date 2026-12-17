import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, enterNumericValue, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.SKETCH_FACE_MOVE_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

test.describe('Face-picked sketch Move detaches freely and Extrude follows', () => {
  test('draw on a face, move the sketch off the face (in-plane + normal), then extrude with no ghost at the face', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    const isTouch = driver.kind !== 'mouse';
    try {
      await gotoApp(page);
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // 1. Create a base block (-15..15 x -15..15, height 10 mm) in Sketch 1 + Extrude 1.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -60, dy: 45 });
      await driver.tap({ dx: 60, dy: -45 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await harness.startKernel();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });

      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);

      const boxShape = (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm;
      if (!boxShape) throw new Error('base solid missing');

      // 2. Start a sketch tool in Part mode and tap the top face of the solid (Sketch Anywhere auto-face).
      await page.getByTestId('rail-part-sketch').click();
      await page.getByTestId('part-sketch-circle').click();
      await expect(page.getByTestId('sketch-anywhere-strip')).toHaveCount(0);
      await expect(page.getByTestId('rail-sketch-plane')).toContainText('Auto');
      await driver.tap({ dx: 0, dy: -20 });
      await expect(page.getByTestId('sketch-plane-strip')).toHaveCount(0);
      await expect(page.getByTestId('rail-sketch-plane')).toHaveAttribute(
        'data-plane-label',
        /Extrude 1/,
        { timeout: 15_000 },
      );

      // Draw a 10 mm circle on the face-picked sketch.
      await driver.tap({ dx: 0, dy: 0 });
      await page.getByTestId('popup-field-diameter').click();
      await enterNumericValue(page, driver.kind, '10', 'done');
      await page.getByTestId('tool-popup-apply').click();

      const afterDraw = await harness.readDocument();
      const faceSketchId = afterDraw.activeSketchId;
      if (!faceSketchId) throw new Error('expected active face sketch');
      const faceSketch = afterDraw.nodes[faceSketchId];
      if (faceSketch?.kind !== 'sketch') throw new Error('missing face sketch');
      const facePlaneBefore = afterDraw.nodes[faceSketch.planeId];
      if (facePlaneBefore?.kind !== 'plane') throw new Error('missing face plane');
      expect(facePlaneBefore.source.kind).toBe('face');
      const originBefore = { ...facePlaneBefore.originMm };

      // 3. Move the whole face-picked sketch (in-plane X +35 mm, Y +15 mm, and normal Z +12 mm).
      await page.getByTestId('rail-select').click();
      await driver.tap({ dx: -220, dy: 160 });
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await page.getByTestId('move-unlock-plane').click();

      await page.getByTestId('move-x').click();
      await enterNumericValue(page, driver.kind, '35', 'done');
      await page.getByTestId('move-y').click();
      await enterNumericValue(page, driver.kind, '15', 'done');
      await page.getByTestId('move-z').click();
      await enterNumericValue(page, driver.kind, '12', isTouch ? 'done' : 'apply');
      if (isTouch) {
        await page.getByTestId('move-apply').click();
      }
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      const afterMove = await harness.readDocument();
      const movedSketch = afterMove.nodes[faceSketchId];
      if (movedSketch?.kind !== 'sketch') throw new Error('missing moved sketch');
      const movedPlane = afterMove.nodes[movedSketch.planeId];
      if (movedPlane?.kind !== 'plane') throw new Error('missing moved plane');
      expect(movedPlane.source).toEqual({ kind: 'free' });
      expect(movedPlane.originMm.x).toBeCloseTo(originBefore.x + 35, 1);
      expect(movedPlane.originMm.y).toBeCloseTo(originBefore.y + 15, 1);
      expect(movedPlane.originMm.z).toBeCloseTo(originBefore.z + 12, 1);
      expect(Object.values(movedSketch.entities).some((e) => e.reference === true)).toBe(false);

      // 4. Switch to Part mode, open Extrude on the moved sketch, verify single preview disc at moved location.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await page.getByTestId('extrude-op-new').click();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });

      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toHaveAttribute('data-tool-preview-meshes', '1', { timeout: 60_000 });
      const extentAttr = (await canvas.getAttribute('data-tool-preview-extent')) ?? '0x0';
      const [extW, extH] = extentAttr.split('x').map(Number);
      // A single 10 mm disc preview (not two discs spanning from the face to the moved location).
      expect(extW).toBeGreaterThan(8);
      expect(extW).toBeLessThan(15);
      expect(extH).toBeGreaterThan(8);
      expect(extH).toBeLessThan(15);

      await saveShot(
        page,
        isTouch ? 'app-02-inner-extrude-preview.png' : 'app-01-desktop-extrude-preview.png',
      );

      // 5. Apply Extrude and verify applied cylinder is centered at the moved plane origin, NOT at the face.
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(2);

      const circleEntity = Object.values(movedSketch.entities).find((e) => e.kind === 'circle');
      if (circleEntity?.kind !== 'circle') throw new Error('missing circle');
      const circleCenterPt = movedSketch.entities[circleEntity.centerPointId];
      if (circleCenterPt?.kind !== 'point') throw new Error('missing circle center');
      const movedYAxis = {
        x: movedPlane.normal.y * movedPlane.xAxis.z - movedPlane.normal.z * movedPlane.xAxis.y,
        y: movedPlane.normal.z * movedPlane.xAxis.x - movedPlane.normal.x * movedPlane.xAxis.z,
        z: movedPlane.normal.x * movedPlane.xAxis.y - movedPlane.normal.y * movedPlane.xAxis.x,
      };
      const expectedWorldX =
        movedPlane.originMm.x +
        movedPlane.xAxis.x * circleCenterPt.xMm +
        movedYAxis.x * circleCenterPt.yMm;
      const expectedWorldY =
        movedPlane.originMm.y +
        movedPlane.xAxis.y * circleCenterPt.xMm +
        movedYAxis.y * circleCenterPt.yMm;

      const cylBox = (await harness.readHarnessState()).model?.shapes[1]?.boundingBoxMm;
      if (!cylBox) throw new Error('extruded cylinder missing');
      const cylMidX = (cylBox.min.x + cylBox.max.x) / 2;
      const cylMidY = (cylBox.min.y + cylBox.max.y) / 2;
      expect(cylMidX).toBeCloseTo(expectedWorldX, 0);
      expect(cylMidY).toBeCloseTo(expectedWorldY, 0);
      expect(cylBox.min.z).toBeCloseTo(movedPlane.originMm.z, 0);
      expect(cylBox.max.z).toBeGreaterThan(boxShape.max.z + 15);
      await saveShot(page, isTouch ? 'app-04-inner-applied.png' : 'app-03-desktop-applied.png');

      // 6. Undo Extrude and Undo Move -> restores face-bound sketch plane cleanly.
      await page.getByTestId('rail-undo').click();
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);
    } finally {
      await driver.dispose();
    }
  });
});
