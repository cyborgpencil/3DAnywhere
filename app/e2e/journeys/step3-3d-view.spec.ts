import { expect, test, type Page } from '@playwright/test';
import type { CameraState } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  expectOverlaysWithinTolerance,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
  );
}

async function drawAnnotatedSketch(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();

  await page.getByTestId('rail-tool-dimensions.dimension').click();
  await driver.tap({ dx: 60, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-dimensions.dimension').click();

  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: 0, dy: -140 });
  await driver.tap({ dx: 80, dy: -140 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.line').click();

  // Select the open-end node so selected-node-tag is also verified in 3D.
  await driver.tap({ dx: 0, dy: -140 });
}

async function runDesktopOverlayChecks(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 50, dy: 55 }, 10);
  await settledCamera(() => harness.readHarnessState());
  await expectOverlaysWithinTolerance(page, harness, 3);

  const beforeZoomIn = (await harness.readHarnessState()).camera.zoom;
  await driver.viewZoom({ dx: 0, dy: 0 }, false);
  await expect
    .poll(async () => (await harness.readHarnessState()).camera.zoom)
    .not.toBe(beforeZoomIn);
  await expectOverlaysWithinTolerance(page, harness, 3);

  const beforeZoomOut = (await harness.readHarnessState()).camera.zoom;
  await driver.viewZoom({ dx: 0, dy: 0 }, true);
  await expect
    .poll(async () => (await harness.readHarnessState()).camera.zoom)
    .not.toBe(beforeZoomOut);
  await expectOverlaysWithinTolerance(page, harness, 3);

  await page.setViewportSize({ width: 1024, height: 640 });
  await expect
    .poll(async () => (await harness.readHarnessState()).viewport)
    .toEqual({ width: 1024, height: 640 });
  await expectOverlaysWithinTolerance(page, harness, 3);

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect
    .poll(async () => (await harness.readHarnessState()).viewport)
    .toEqual({ width: 1280, height: 720 });
  await expectOverlaysWithinTolerance(page, harness, 3);
}

test.describe('step 3 3D view journey', () => {
  test('orbits, toggles projection, keeps XY sketch editable and overlays anchored in 3D, looks back to Sketch, and starts XZ sketch', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
      await expect(page.getByTestId('view-cube')).toBeVisible();

      const dragViewCube = async (): Promise<void> => {
        const canvas = await page.getByTestId('app-canvas').boundingBox();
        const cube = await page.getByTestId('view-cube').boundingBox();
        if (!canvas || !cube) throw new Error('Missing canvas or view-cube');
        const cx = Math.floor(canvas.x + canvas.width / 2);
        const cy = Math.floor(canvas.y + canvas.height / 2);
        const from = {
          dx: Math.round(cube.x + cube.width / 2 - cx),
          dy: Math.round(cube.y + cube.height / 2 - cy),
        };
        // Up-left tips the cube about 45° toward Front and Right; TOP stays visible to tap.
        await driver.drag(from, { dx: from.dx - 30, dy: from.dy - 30 }, 10);
      };

      // Empty-space orbit leaves sketch-normal and a second drag still orbits.
      const beforeOrbit = (await harness.readHarnessState()).camera;
      await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
      const midOrbit = (await harness.readHarnessState()).camera;
      expect(positionChanged(beforeOrbit, midOrbit)).toBe(true);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await driver.viewOrbit({ dx: -40, dy: 80 }, { dx: -120, dy: 40 }, 12);
      const afterOrbit = (await harness.readHarnessState()).camera;
      expect(positionChanged(midOrbit, afterOrbit)).toBe(true);

      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      // Projection toggle changes camera.projection from sketch and from 3D.
      // Wait out the face-snap tween so the pose compare is not mid-animation.
      const beforeToggle = await settledCamera(() => harness.readHarnessState());
      expect(beforeToggle.projection).toBe('orthographic');
      await page.keyboard.press('p');
      const perspToggle = (await harness.readHarnessState()).camera;
      expect(perspToggle.projection).toBe('perspective');
      expect(perspToggle.target).toEqual(beforeToggle.target);
      expect(perspToggle.position).toEqual(beforeToggle.position);
      expect(perspToggle.up).toEqual(beforeToggle.up);
      await expect(page.getByTestId('view-cube-persp')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'persp');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await page.keyboard.press('p');
      const orthoAgain = (await harness.readHarnessState()).camera;
      expect(orthoAgain.projection).toBe('orthographic');
      expect(orthoAgain.zoom).toBeCloseTo(beforeToggle.zoom, 3);
      await expect(page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');
      await dragViewCube();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      const projBefore = (await harness.readHarnessState()).camera.projection;
      await page.keyboard.press('p');
      expect((await harness.readHarnessState()).camera.projection).not.toBe(projBefore);
      await page.getByTestId('view-cube-ortho').click();
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      // Draw on XY with constraints, dimension, open ends, and selected node; verify overlays stay anchored in 3D.
      await drawAnnotatedSketch(page, driver);
      const afterDraw = await harness.readDocument();
      const sketchId = afterDraw.activeSketchId;
      expect(sketchId).toBeTruthy();
      const sketch = afterDraw.nodes[sketchId ?? ''];
      expect(sketch?.kind).toBe('sketch');
      const entityCount = sketch?.kind === 'sketch' ? Object.keys(sketch.entities).length : 0;
      expect(entityCount).toBeGreaterThan(0);

      await expect(page.locator('[data-testid^="constraint-icon-"]')).not.toHaveCount(0);
      await expect(page.locator('[data-testid^="dim-label-"]')).not.toHaveCount(0);
      await expect(page.locator('[data-testid^="profile-tag-"]')).not.toHaveCount(0);
      await expect(page.getByTestId('open-end-tag')).toHaveCount(2);
      await expect(page.getByTestId('selected-node-tag')).toBeVisible();
      const checked2d = await expectOverlaysWithinTolerance(page, harness, 3);
      expect(checked2d).toBeGreaterThan(0);
      const firstGlyph = page.locator('[data-testid^="constraint-icon-"]').first();
      const glyphBefore = await firstGlyph.boundingBox();
      expect(glyphBefore).not.toBeNull();

      // Tap Top again to unlock before orbiting into 3D so tapping Top afterward re-snaps to Top.
      await page.getByTestId('view-cube-face-top').click();
      await dragViewCube();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
      await expect(page.getByTestId('sketch-svg')).toHaveAttribute('aria-hidden', 'true');
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('open-end-ring')).toHaveCount(2);
      await expectOverlaysWithinTolerance(page, harness, 3);

      const glyphAfter = await firstGlyph.boundingBox();
      expect(glyphAfter).not.toBeNull();
      if (glyphBefore && glyphAfter) {
        expect(
          Math.hypot(glyphAfter.x - glyphBefore.x, glyphAfter.y - glyphBefore.y),
        ).toBeGreaterThan(5);
      }

      // Toggle to perspective 3D view and verify overlays track perspective anchors.
      await page.getByTestId('view-cube-persp').click();
      await expect
        .poll(async () => (await harness.readHarnessState()).camera.projection)
        .toBe('perspective');
      await settledCamera(() => harness.readHarnessState());
      await expectOverlaysWithinTolerance(page, harness, 3);

      if (testInfo.project.name === 'desktop-mouse') {
        await runDesktopOverlayChecks(page, driver, harness);
      }

      const in3d = await harness.readDocument();
      expect(in3d.activeSketchId).toBe(sketchId);
      const still = in3d.nodes[sketchId ?? ''];
      expect(still?.kind === 'sketch' ? Object.keys(still.entities).length : 0).toBe(entityCount);

      await page.getByTestId('view-cube-ortho').click();
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
      await expect(page.getByTestId('sketch-svg')).toHaveAttribute('aria-hidden', 'false');
      await expectOverlaysWithinTolerance(page, harness, 3);

      // Switch to Part mode: glyphs, profile tags, open-end tags, and selected-node tag hide even with Show dims on.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      const finished = await harness.readDocument();
      expect(finished.activeSketchId).toBeNull();
      await expect(page.locator('[data-testid^="constraint-icon-"]')).toHaveCount(0);
      await expect(page.locator('[data-testid^="profile-tag-"]')).toHaveCount(0);
      await expect(page.getByTestId('open-end-tag')).toHaveCount(0);
      await expect(page.getByTestId('selected-node-tag')).toHaveCount(0);
      await expect(page.getByTestId('open-end-ring')).toHaveCount(0);

      await page.getByTestId('rail-show').click();
      await page.getByTestId('show-sketch-dimensions').click();
      await expect(page.locator('[data-testid^="dim-label-"]')).not.toHaveCount(0);
      await expect(page.locator('[data-testid^="constraint-icon-"]')).toHaveCount(0);
      await expect(page.locator('[data-testid^="profile-tag-"]')).toHaveCount(0);
      await expect(page.getByTestId('open-end-tag')).toHaveCount(0);
      await expect(page.getByTestId('selected-node-tag')).toHaveCount(0);
      await page.getByTestId('show-sketch-dimensions').click();
      await page.getByTestId('rail-show').click();

      await page.getByTestId('bottom-tab-add').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.getByTestId('new-sketch-plane-xz').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      const next = await harness.readDocument();
      expect(next.activeSketchId).toBeTruthy();
      const sk = next.nodes[next.activeSketchId ?? ''];
      expect(sk?.kind).toBe('sketch');
      if (sk?.kind === 'sketch') {
        const plane = next.nodes[sk.planeId];
        expect(
          plane?.kind === 'plane' && plane.source.kind === 'base' ? plane.source.plane : null,
        ).toBe('XZ');
      }
    } finally {
      if (testInfo.project.name === 'desktop-mouse') {
        await page.setViewportSize({ width: 1280, height: 720 });
      }
      await driver.dispose();
    }
  });
});
