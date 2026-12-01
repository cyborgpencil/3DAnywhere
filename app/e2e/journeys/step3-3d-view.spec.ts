import { expect, test, type Page } from '@playwright/test';
import type { CameraState } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
  );
}

async function drawAppliedRectangle(
  page: Page,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
}

test.describe('step 3 3D view journey', () => {
  test('orbits, toggles projection, keeps XY sketch editable in 3D, looks back to Sketch, and starts XZ sketch', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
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
        await driver.drag(from, { dx: from.dx + 80, dy: from.dy - 80 }, 10);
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
      expect((await harness.readHarnessState()).camera.projection).toBe('orthographic');
      await page.keyboard.press('p');
      expect((await harness.readHarnessState()).camera.projection).toBe('perspective');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await page.keyboard.press('p');
      expect((await harness.readHarnessState()).camera.projection).toBe('orthographic');
      await dragViewCube();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      const projBefore = (await harness.readHarnessState()).camera.projection;
      await page.keyboard.press('p');
      expect((await harness.readHarnessState()).camera.projection).not.toBe(projBefore);
      await page.getByTestId('view-cube-ortho').click();
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      // Draw on XY, unlock & orbit into 3D via the cube, stay editable, and Top face returns to Top.
      await drawAppliedRectangle(page, driver);
      const afterDraw = await harness.readDocument();
      const sketchId = afterDraw.activeSketchId;
      expect(sketchId).toBeTruthy();
      const sketch = afterDraw.nodes[sketchId ?? ''];
      expect(sketch?.kind).toBe('sketch');
      const entityCount = sketch?.kind === 'sketch' ? Object.keys(sketch.entities).length : 0;
      expect(entityCount).toBeGreaterThan(0);

      // Tap Top again to unlock before orbiting into 3D so tapping Top afterward re-snaps to Top.
      await page.getByTestId('view-cube-face-top').click();
      await dragViewCube();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
      await expect(page.getByTestId('sketch-svg')).toHaveAttribute('aria-hidden', 'true');

      const in3d = await harness.readDocument();
      expect(in3d.activeSketchId).toBe(sketchId);
      const still = in3d.nodes[sketchId ?? ''];
      expect(still?.kind === 'sketch' ? Object.keys(still.entities).length : 0).toBe(entityCount);

      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
      await expect(page.getByTestId('sketch-svg')).toHaveAttribute('aria-hidden', 'false');

      // Switch to Part mode, then create a new sketch on XZ and confirm it looks at XZ.
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      const finished = await harness.readDocument();
      expect(finished.activeSketchId).toBeNull();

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
      await driver.dispose();
    }
  });
});
