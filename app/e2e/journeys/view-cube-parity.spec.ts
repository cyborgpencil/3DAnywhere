import { expect, test, type Page } from '@playwright/test';
import type { CameraState } from '@3da/core';
import { cameraRotationKey } from '@3da/ui';
import { gotoApp, createHarnessClient, createInputDriver, expectV2Screenshot } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
  );
}

async function expectCubeMatchesCamera(page: Page, camera: CameraState): Promise<void> {
  await expect(page.getByTestId('view-cube')).toHaveAttribute(
    'data-rotation-key',
    cameraRotationKey(camera),
  );
}

function viewDirection(a: CameraState): { x: number; y: number; z: number } {
  const dx = a.position.x - a.target.x;
  const dy = a.position.y - a.target.y;
  const dz = a.position.z - a.target.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { x: dx / len, y: dy / len, z: dz / len };
}

function directionChanged(a: CameraState, b: CameraState): boolean {
  const da = viewDirection(a);
  const db = viewDirection(b);
  return Math.hypot(da.x - db.x, da.y - db.y, da.z - db.z) > 1e-3;
}

function targetChanged(a: CameraState, b: CameraState): boolean {
  return (
    Math.hypot(a.target.x - b.target.x, a.target.y - b.target.y, a.target.z - b.target.z) > 1e-2
  );
}

function upChanged(a: CameraState, b: CameraState): boolean {
  return a.up.x !== b.up.x || a.up.y !== b.up.y || a.up.z !== b.up.z;
}

async function canvasOffsetOf(
  page: Page,
  testId: string,
  inset: { readonly dx?: number; readonly dy?: number } = {},
): Promise<{ dx: number; dy: number }> {
  const canvas = await page.getByTestId('app-canvas').boundingBox();
  const target = await page.getByTestId(testId).boundingBox();
  if (!canvas || !target) {
    throw new Error(`Missing bounding box for ${testId}`);
  }
  const cx = Math.floor(canvas.x + canvas.width / 2);
  const cy = Math.floor(canvas.y + canvas.height / 2);
  return {
    dx: Math.round(target.x + target.width / 2 - cx + (inset.dx ?? 0)),
    dy: Math.round(target.y + target.height / 2 - cy + (inset.dy ?? 0)),
  };
}

async function box(
  page: Page,
  testId: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await page.getByTestId(testId).boundingBox();
  if (!b) throw new Error(`Missing bounding box for ${testId}`);
  return b;
}

async function expectCardInsideWindow(page: Page): Promise<void> {
  const vp = page.viewportSize();
  if (!vp) throw new Error('No viewport');
  await expect
    .poll(async () => {
      const card = await page.getByTestId('view-cube-card').boundingBox();
      if (!card) return false;
      return (
        card.x >= 0 &&
        card.y >= 0 &&
        card.x + card.width <= vp.width &&
        card.y + card.height <= vp.height
      );
    })
    .toBe(true);
}

async function resetReady(page: Page): Promise<ReturnType<typeof createHarnessClient>> {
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

test.describe('view cube parity with the earlier app', () => {
  test('camera-synced cube, face lock + Ortho, canvas orbit lock vs cube/middle drag, 6-button fan, and Fit', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const vp = page.viewportSize();
      if (!vp) throw new Error('Missing viewport');

      // 128 px SVG (72 px edge) camera-synced view cube with redesigned 6-button fan, no satellites or drag handle.
      const cube = await box(page, 'view-cube');
      expect(Math.round(cube.width)).toBe(128);
      expect(Math.round(cube.height)).toBe(128);
      await expect(page.getByTestId('view-cube')).toHaveAttribute('data-cursor', 'grab');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'none');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-front')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-face-right')).toHaveCount(0);
      await expect(page.locator('[data-testid^="view-cube-sat-"]')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-drag-handle')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-home')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-zoom-in')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-iso')).toHaveCount(0);
      await expect(page.getByTestId('view-tools').locator('button')).toHaveCount(6);

      await expectV2Screenshot(page, 'view-cube-fan.png');

      await page.getByTestId('view-cube-fit').dispatchEvent('pointerdown', { pointerId: 1 });
      await expect(page.getByTestId('status-pill')).toContainText('Fit all');
      await page.getByTestId('view-cube-fit').dispatchEvent('pointerup', { pointerId: 1 });

      // Dragging the cube orbits at bottom-right without moving the card and rotates visible cube faces.
      // The cube follows the hand (one radian per 36 px): a short up-left drag from Top shows Front and Right.
      const cardBefore = await box(page, 'view-cube-card');
      expect(cardBefore.x).toBeGreaterThan(vp.width / 2);
      expect(cardBefore.y).toBeGreaterThan(vp.height / 2);
      const camBeforeCube = (await harness.readHarnessState()).camera;
      const cubeCenter = await canvasOffsetOf(page, 'view-cube');
      await driver.drag(cubeCenter, { dx: cubeCenter.dx - 20, dy: cubeCenter.dy - 20 }, 8);
      expect(await box(page, 'view-cube-card')).toEqual(cardBefore);
      const afterCubeDrag = (await harness.readHarnessState()).camera;
      expect(positionChanged(camBeforeCube, afterCubeDrag)).toBe(true);
      await expectCubeMatchesCamera(page, afterCubeDrag);
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-front')).toHaveText('FRONT');
      await expect(page.getByTestId('view-cube-face-right')).toHaveText('RIGHT');

      // Switch to Persp, then tap FRONT -> animates to Front · Ortho, enters locked state + badge + pill.
      await page.getByTestId('view-cube-persp').click();
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'persp');
      await driver.tap(await canvasOffsetOf(page, 'view-cube-face-front'));
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'front');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');
      await expect(page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('view-cube-face-front')).toHaveAttribute('data-locked', 'true');
      await expect(page.getByTestId('view-cube-lock-badge')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Front locked · Ortho');
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front · Ortho$/);

      // While locked: dragging pans parallel to the locked view (direction stays locked) rather than orbiting;
      // left-drag on desktop still does not move camera; scroll/pinch zoom and drawing tools keep working.
      const lockedCam = await settledCamera(() => harness.readHarnessState());
      if (testInfo.project.name === 'desktop-mouse') {
        await driver.drag({ dx: -80, dy: 0 }, { dx: 40, dy: 60 }, 8);
        expect(positionChanged(lockedCam, (await harness.readHarnessState()).camera)).toBe(false);
        await driver.viewOrbit({ dx: -40, dy: 0 }, { dx: 80, dy: 60 }, 10);
        const afterLockedOrbitDrag = (await harness.readHarnessState()).camera;
        expect(targetChanged(lockedCam, afterLockedOrbitDrag)).toBe(true);
        expect(directionChanged(lockedCam, afterLockedOrbitDrag)).toBe(false);
        await expect(page.getByTestId('view-cube-card')).toHaveAttribute(
          'data-view-locked',
          'front',
        );
        await expect(page.getByTestId('view-cube-card')).toHaveAttribute(
          'data-projection',
          'ortho',
        );
        // Active drawing tool keeps drawing rather than panning while locked.
        await page.getByTestId('rail-tool-sketch.line').click();
        const camBeforeToolDrag = (await harness.readHarnessState()).camera;
        await driver.drag({ dx: -40, dy: -20 }, { dx: 20, dy: -20 }, 6);
        expect(targetChanged(camBeforeToolDrag, (await harness.readHarnessState()).camera)).toBe(
          false,
        );
        await harness.deactivateTool('discard');
      } else {
        await driver.viewOrbit({ dx: -40, dy: 0 }, { dx: 100, dy: -60 }, 10);
        const afterLockedTouchDrag = (await harness.readHarnessState()).camera;
        expect(targetChanged(lockedCam, afterLockedTouchDrag)).toBe(true);
        expect(directionChanged(lockedCam, afterLockedTouchDrag)).toBe(false);
        await expect(page.getByTestId('view-cube-card')).toHaveAttribute(
          'data-view-locked',
          'front',
        );
      }

      // Rotating the ViewCube automatically unlocks the view and restores regular orbit navigation.
      const camBeforeLockedCubeDrag = (await harness.readHarnessState()).camera;
      await driver.drag(cubeCenter, { dx: cubeCenter.dx + 16, dy: cubeCenter.dy + 16 }, 8);
      const camAfterCubeDrag = (await harness.readHarnessState()).camera;
      expect(directionChanged(camBeforeLockedCubeDrag, camAfterCubeDrag)).toBe(true);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'none');
      await expect(page.getByTestId('view-cube-lock-badge')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');
      await expect(page.getByTestId('view-cube-face-top')).toBeVisible();
      await driver.viewOrbit({ dx: -40, dy: 0 }, { dx: 60, dy: 50 }, 10);
      expect(directionChanged(camAfterCubeDrag, (await harness.readHarnessState()).camera)).toBe(
        true,
      );

      // Tapping another face re-locks to that face.
      await driver.tap(await canvasOffsetOf(page, 'view-cube-face-top'));
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Top locked · Ortho');
      const topLockedCam = await settledCamera(() => harness.readHarnessState());

      // 90° CW/CCW roll, Look at… (origin), and Fit work while locked and keep the lock.
      await page.getByTestId('view-cube-roll-right').click();
      await page.waitForTimeout(350);
      const rolledCam = await settledCamera(() => harness.readHarnessState());
      expect(upChanged(topLockedCam, rolledCam)).toBe(true);
      await expectCubeMatchesCamera(page, rolledCam);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
      await page.getByTestId('view-cube-roll-left').click();
      await page.waitForTimeout(350);
      const unrolledCam = await settledCamera(() => harness.readHarnessState());
      expect(unrolledCam.up.x).toBeCloseTo(topLockedCam.up.x, 3);
      expect(unrolledCam.up.y).toBeCloseTo(topLockedCam.up.y, 3);

      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
      const pannedCam = (await harness.readHarnessState()).camera;
      expect(pannedCam.target.x).not.toBeCloseTo(0, 1);
      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('status-pill')).toContainText('Looking at origin');
      const originCam = await settledCamera(() => harness.readHarnessState());
      expect(originCam.target.x).toBeCloseTo(0, 2);
      expect(originCam.target.y).toBeCloseTo(0, 2);
      expect(originCam.target.z).toBeCloseTo(0, 2);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');

      await page.getByTestId('view-cube-fit').click();
      await page.waitForTimeout(350);
      const fitted = await settledCamera(() => harness.readHarnessState());
      await page.keyboard.press('-');
      await page.keyboard.press('-');
      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
      expect((await harness.readHarnessState()).camera.zoom).not.toBeCloseTo(fitted.zoom, 3);
      await page.getByTestId('view-cube-fit').click();
      await page.waitForTimeout(350);
      const refit = await settledCamera(() => harness.readHarnessState());
      expect(refit.zoom).toBeCloseTo(fitted.zoom, 3);
      expect(refit.target.x).toBeCloseTo(fitted.target.x, 3);
      expect(refit.target.y).toBeCloseTo(fitted.target.y, 3);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');

      // Under-4px press on the locked face taps and unlocks; 1-finger canvas orbit works again.
      const topCenter = await canvasOffsetOf(page, 'view-cube-face-top');
      await driver.drag(topCenter, { dx: topCenter.dx + 3, dy: topCenter.dy }, 3);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'none');
      await expect(page.getByTestId('view-cube-lock-badge')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');

      if (testInfo.project.name !== 'desktop-mouse') {
        const beforeUnlockOrbit = (await harness.readHarnessState()).camera;
        await driver.viewOrbit({ dx: -40, dy: 0 }, { dx: 80, dy: 60 }, 10);
        expect(positionChanged(beforeUnlockOrbit, (await harness.readHarnessState()).camera)).toBe(
          true,
        );
      }

      // Tap face to lock, then tap Persp (and 'P') to unlock / toggle projection.
      await page.getByTestId('view-cube-face-top').click();
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
      const beforePersp = (await harness.readHarnessState()).camera;
      await page.getByTestId('view-cube-persp').click();
      const afterPersp = (await harness.readHarnessState()).camera;
      expect(afterPersp.projection).toBe('perspective');
      expect(afterPersp.target).toEqual(beforePersp.target);
      expect(afterPersp.position).toEqual(beforePersp.position);
      expect(afterPersp.up).toEqual(beforePersp.up);
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'none');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'persp');
      await expect(page.getByTestId('view-cube-persp')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('p');
      const afterP = (await harness.readHarnessState()).camera;
      expect(afterP.projection).toBe('orthographic');
      expect(afterP.zoom).toBeCloseTo(beforePersp.zoom, 3);
      await expect(page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-projection', 'ortho');

      // Shift+click opposite face and Outliner Sketch 1 Look at…
      await page.getByTestId('view-cube-face-top').click({ modifiers: ['Shift'] });
      await settledCamera(() => harness.readHarnessState());
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute(
        'data-view-locked',
        'bottom',
      );
      await expect(page.getByTestId('status-pill')).toHaveAttribute(
        'data-view',
        /^Bottom · Ortho$/,
      );

      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId('outliner-list').getByRole('button', { name: 'Sketch 1' }).click();
      await page.getByTestId('outliner-close').click();
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'none');
      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('status-pill')).toContainText('Looking at Sketch 1');

      // Entering Part mode uses default iso-se (FRONT, RIGHT, TOP visible).
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('view-cube-face-front')).toHaveText('FRONT');
      await expect(page.getByTestId('view-cube-face-right')).toHaveText('RIGHT');
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-back')).toHaveCount(0);
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-draw').click();

      const fanIds = [
        'view-cube-ortho',
        'view-cube-persp',
        'view-cube-roll-left',
        'view-cube-roll-right',
        'view-cube-fit',
        'view-cube-look-at',
      ];
      for (const id of fanIds) {
        const b = await box(page, id);
        expect(b.width).toBeGreaterThanOrEqual(24);
        expect(b.height).toBeGreaterThanOrEqual(24);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
        expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
      }
      if (testInfo.project.name === 'desktop-mouse') {
        const perspBox = await box(page, 'view-cube-persp');
        await page.mouse.move(perspBox.x + perspBox.width / 2, perspBox.y + perspBox.height / 2);
        await page.waitForTimeout(450);
        await expect(page.getByTestId('desktop-tooltip')).toContainText('Perspective');
        await expect(page.getByTestId('desktop-tooltip')).toContainText('P');
        await page.keyboard.press('Escape');

        await expect(page.getByTestId('view-cube-fit')).toHaveAttribute(
          'aria-label',
          'Fit all (F)',
        );
        const fitBox = await box(page, 'view-cube-fit');
        await page.mouse.move(fitBox.x + fitBox.width / 2, fitBox.y + fitBox.height / 2);
        await page.waitForTimeout(450);
        await expect(page.getByTestId('desktop-tooltip')).toContainText('Fit all');
        await expect(page.getByTestId('desktop-tooltip').locator('kbd')).toHaveText('F');
        await page.keyboard.press('Escape');

        // Desktop view keys: = / + zoom in (mirroring -), F and Home match fan Fit all in Sketch and Part modes.
        await page.getByTestId('view-cube-fit').click();
        await page.waitForTimeout(350);
        const fanFitCam = await settledCamera(() => harness.readHarnessState());

        await page.keyboard.press('-');
        const zoomedOutCam = (await harness.readHarnessState()).camera;
        expect(zoomedOutCam.zoom).toBeLessThan(fanFitCam.zoom);

        await page.keyboard.press('=');
        const zoomedBackCam = (await harness.readHarnessState()).camera;
        expect(zoomedBackCam.zoom).toBeCloseTo(fanFitCam.zoom, 3);

        await page.keyboard.press('+');
        const zoomedInCam = (await harness.readHarnessState()).camera;
        expect(zoomedInCam.zoom).toBeGreaterThan(fanFitCam.zoom);

        await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
        await page.keyboard.press('f');
        await page.waitForTimeout(350);
        const keyFitCam = await settledCamera(() => harness.readHarnessState());
        expect(keyFitCam.zoom).toBeCloseTo(fanFitCam.zoom, 3);
        expect(keyFitCam.target.x).toBeCloseTo(fanFitCam.target.x, 3);
        expect(keyFitCam.target.y).toBeCloseTo(fanFitCam.target.y, 3);
        expect(keyFitCam.target.z).toBeCloseTo(fanFitCam.target.z, 3);
        expect(keyFitCam.position.x).toBeCloseTo(fanFitCam.position.x, 3);
        expect(keyFitCam.position.y).toBeCloseTo(fanFitCam.position.y, 3);
        expect(keyFitCam.position.z).toBeCloseTo(fanFitCam.position.z, 3);

        await page.keyboard.press('-');
        await driver.viewPan({ dx: 0, dy: 0 }, { dx: -80, dy: -60 });
        await page.keyboard.press('Home');
        await page.waitForTimeout(350);
        const homeFitCam = await settledCamera(() => harness.readHarnessState());
        expect(homeFitCam.zoom).toBeCloseTo(fanFitCam.zoom, 3);
        expect(homeFitCam.target.x).toBeCloseTo(fanFitCam.target.x, 3);
        expect(homeFitCam.target.y).toBeCloseTo(fanFitCam.target.y, 3);

        await page.getByTestId('mode-dropdown').click();

        await page.getByTestId('mode-part').click();
        await page.waitForTimeout(350);
        await page.getByTestId('view-cube-fit').click();
        await page.waitForTimeout(350);
        const partFanFit = await settledCamera(() => harness.readHarnessState());
        await page.keyboard.press('-');
        await page.keyboard.press('=');
        expect((await harness.readHarnessState()).camera.zoom).toBeCloseTo(partFanFit.zoom, 3);
        await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
        await page.keyboard.press('f');
        await page.waitForTimeout(350);
        const partKeyFit = await settledCamera(() => harness.readHarnessState());
        expect(partKeyFit.zoom).toBeCloseTo(partFanFit.zoom, 3);
        expect(partKeyFit.target.x).toBeCloseTo(partFanFit.target.x, 3);
        expect(partKeyFit.target.y).toBeCloseTo(partFanFit.target.y, 3);
        expect(partKeyFit.target.z).toBeCloseTo(partFanFit.target.z, 3);
        await page.getByTestId('mode-dropdown').click();
        await page.getByTestId('mode-draw').click();
      }
    } finally {
      await driver.dispose();
    }
  });

  test('resizing across cover, inner, and desktop keeps the card inside the window and snaps on cover screen', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      const start = page.viewportSize();
      for (const vp of [
        { width: 360, height: 787 },
        { width: 752, height: 835 },
        { width: 1024, height: 640 },
        { width: 1280, height: 720 },
        { width: 2560, height: 1600 },
      ]) {
        await page.setViewportSize(vp);
        await expect(page.getByTestId('view-cube-card')).toBeVisible();
        await expectCardInsideWindow(page);
      }
      await page.setViewportSize({ width: 360, height: 787 });
      await expectCardInsideWindow(page);
      await driver.tap(await canvasOffsetOf(page, 'view-cube-face-top'));
      await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top · Ortho$/);
      if (start) {
        await page.setViewportSize(start);
        await expectCardInsideWindow(page);
      }
    } finally {
      await driver.dispose();
    }
  });
});
