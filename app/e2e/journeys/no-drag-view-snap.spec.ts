import { expect, test, type Page } from '@playwright/test';
import type { CameraState } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

function angleFromTopDeg(cam: CameraState): number {
  const dx = cam.position.x - cam.target.x;
  const dy = cam.position.y - cam.target.y;
  const dz = cam.position.z - cam.target.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-9) return 0;
  const cos = Math.max(-1, Math.min(1, dz / dist));
  return (Math.acos(cos) * 180) / Math.PI;
}

async function resetReadySketch(page: Page): Promise<ReturnType<typeof createHarnessClient>> {
  const harness = createHarnessClient(page);
  await expect
    .poll(async () => (await harness.readHarnessState()).launch.status)
    .not.toMatch(/^(idle|loading)$/);
  if ((await page.getByTestId('recovery-prompt-discard').count()) > 0) {
    await page.getByTestId('recovery-prompt-discard').click();
    await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);
  }
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  return harness;
}

test.describe('no drag view snap and explicit view shortcuts', () => {
  test('never auto-snaps on orbit/pan/zoom near Top and snaps on ViewCube or Numpad', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = await resetReadySketch(page);
    try {
      // Small orbit (~2.9° off Top: 10 px crosses touch 8 px threshold, 10 * 0.005 rad ≈ 2.86°)
      // must stay tilted and never snap back to Top.
      await driver.viewOrbit({ dx: 0, dy: 0 }, { dx: 10, dy: 0 }, 6);
      const afterSmallOrbit = (await harness.readHarnessState()).camera;
      const smallTiltDeg = angleFromTopDeg(afterSmallOrbit);
      expect(smallTiltDeg).toBeGreaterThan(1.5);
      expect(smallTiltDeg).toBeLessThan(5);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');

      // Pan and wheel zoom at 2° off Top must also keep the tilt instead of flattening to 0°.
      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 40, dy: 25 }, 6);
      const afterPan = (await harness.readHarnessState()).camera;
      expect(angleFromTopDeg(afterPan)).toBeCloseTo(smallTiltDeg, 1);

      await driver.viewZoom({ dx: 60, dy: -40 }, false);
      const afterZoom = (await harness.readHarnessState()).camera;
      expect(angleFromTopDeg(afterZoom)).toBeCloseTo(smallTiltDeg, 1);

      // Orbit further to expose ViewCube FRONT and TOP faces cleanly, verify no snap, then click FRONT and TOP.
      await driver.viewOrbit({ dx: 0, dy: 40 }, { dx: -80, dy: -80 }, 10);
      const afterCubeOrbit = (await harness.readHarnessState()).camera;
      expect(angleFromTopDeg(afterCubeOrbit)).toBeGreaterThan(15);

      await expect(page.getByTestId('view-cube-face-front')).toBeVisible();
      await page.getByTestId('view-cube-face-front').click();
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front · Ortho$/);

      if (testInfo.project.name === 'desktop-mouse') {
        await page.keyboard.press('Numpad7');
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top · Ortho$/);
        await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

        await page.keyboard.press('Numpad1');
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          /^Front · Ortho$/,
        );

        await page.keyboard.press('Control+Numpad1');
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          /^Back · Ortho$/,
        );

        await page.keyboard.press('Numpad3');
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          /^Right · Ortho$/,
        );

        await page.keyboard.press('Numpad5');
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          /^Right · Persp$/,
        );

        // Returning to Top via Numpad7 from Persp restores Top · Ortho and Sketch view mode.
        await page.keyboard.press('Numpad7');
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top · Ortho$/);
        await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      } else {
        // Drag the ViewCube down to tilt Front toward Top without auto-snapping, then tap TOP to snap.
        const canvas = await page.getByTestId('app-canvas').boundingBox();
        const cube = await page.getByTestId('view-cube').boundingBox();
        if (!canvas || !cube) throw new Error('Missing canvas or view-cube');
        const cx = Math.floor(canvas.x + canvas.width / 2);
        const cy = Math.floor(canvas.y + canvas.height / 2);
        const cubeCenter = {
          dx: Math.round(cube.x + cube.width / 2 - cx),
          dy: Math.round(cube.y + cube.height / 2 - cy),
        };
        await driver.drag(cubeCenter, { dx: cubeCenter.dx, dy: cubeCenter.dy + 24 }, 8);
        await expect(page.getByTestId('view-cube-face-top')).toBeVisible();
        await page.getByTestId('view-cube-face-top').click();
        await settledCamera(() => harness.readHarnessState());
        await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top · Ortho$/);
        await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      }
    } finally {
      await driver.dispose();
    }
  });
});
