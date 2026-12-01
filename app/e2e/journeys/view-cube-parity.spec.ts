import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, expectV2Screenshot } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';
import type { CameraState } from '@3da/core';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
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
  test('face taps, under-4px tap vs drag, cube-drag orbit, 6-button fan, and Fit all work together', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);

      // 84 px cube with redesigned 6-button fan (Ortho/Persp, 90° CCW/CW, Fit, Look at…), no satellites or drag handle.
      const cube = await box(page, 'view-cube');
      expect(Math.round(cube.width)).toBe(84);
      expect(Math.round(cube.height)).toBe(84);
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-front')).toHaveText('FRT');
      await expect(page.getByTestId('view-cube-face-right')).toHaveText('RGT');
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

      // Face taps and Shift+click opposite face.
      for (const [face, label] of [
        ['front', 'Front'],
        ['right', 'Right'],
        ['top', 'Top'],
      ] as const) {
        await driver.tap(await canvasOffsetOf(page, `view-cube-face-${face}`));
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          new RegExp(`^${label} ·`),
        );
      }
      await page.getByTestId('view-cube-face-front').click({ modifiers: ['Shift'] });
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Back ·/);

      // Under-4px press is a tap; longer drag orbits instead.
      const face = await canvasOffsetOf(page, 'view-cube-face-front');
      await driver.drag(face, { dx: face.dx + 3, dy: face.dy }, 3);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front ·/);

      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top ·/);
      const beforeDrag = await settledCamera(() => harness.readHarnessState());
      const again = await canvasOffsetOf(page, 'view-cube-face-front');
      await driver.drag(again, { dx: again.dx + 6, dy: again.dy }, 3);
      const afterDrag = (await harness.readHarnessState()).camera;
      expect(positionChanged(beforeDrag, afterDrag)).toBe(true);
      await expect(page.getByTestId('status-pill')).not.toHaveAttribute('data-view', /^Front ·/);

      // Cube drag orbits at bottom-right corner without moving the card.
      const vp = page.viewportSize();
      if (!vp) throw new Error('Missing viewport');
      const cardBefore = await box(page, 'view-cube-card');
      expect(cardBefore.x).toBeGreaterThan(vp.width / 2);
      expect(cardBefore.y).toBeGreaterThan(vp.height / 2);
      const camBeforeCube = (await harness.readHarnessState()).camera;
      const cubeCenter = await canvasOffsetOf(page, 'view-cube');
      await driver.drag(cubeCenter, { dx: cubeCenter.dx + 90, dy: cubeCenter.dy + 40 }, 12);
      expect(await box(page, 'view-cube-card')).toEqual(cardBefore);
      expect(positionChanged(camBeforeCube, (await harness.readHarnessState()).camera)).toBe(true);

      // Ortho | Persp toggle & 'P' shortcut, 90° CW & 90° CCW roll, Look at… (origin & Outliner), Fit, '-' key.
      await expect(page.getByTestId('view-cube-ortho')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('view-cube-persp')).toHaveAttribute('aria-pressed', 'false');
      await page.getByTestId('view-cube-persp').click();
      expect((await harness.readHarnessState()).camera.projection).toBe('perspective');
      await expect(page.getByTestId('view-cube-persp')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('p');
      expect((await harness.readHarnessState()).camera.projection).toBe('orthographic');
      await page.getByTestId('view-cube-persp').click();
      await page.getByTestId('view-cube-ortho').click();
      expect((await harness.readHarnessState()).camera.projection).toBe('orthographic');

      await page.getByTestId('view-cube-face-top').click();
      const startCam = await settledCamera(() => harness.readHarnessState());
      await page.getByTestId('view-cube-roll-right').click();
      await page.waitForTimeout(400);
      const rolledCam = await settledCamera(() => harness.readHarnessState());
      expect(upChanged(startCam, rolledCam)).toBe(true);
      await page.getByTestId('view-cube-roll-left').click();
      await page.waitForTimeout(400);
      const unrolledCam = await settledCamera(() => harness.readHarnessState());
      expect(unrolledCam.up.x).toBeCloseTo(startCam.up.x, 3);
      expect(unrolledCam.up.y).toBeCloseTo(startCam.up.y, 3);

      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
      const pannedCam = (await harness.readHarnessState()).camera;
      expect(pannedCam.target.x).not.toBeCloseTo(0, 1);
      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('status-pill')).toContainText('Looking at origin');
      const originCam = await settledCamera(() => harness.readHarnessState());
      expect(originCam.target.x).toBeCloseTo(0, 2);
      expect(originCam.target.y).toBeCloseTo(0, 2);
      expect(originCam.target.z).toBeCloseTo(0, 2);

      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId('outliner-list').getByRole('button', { name: 'Sketch 1' }).click();
      await page.getByTestId('outliner-close').click();
      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('status-pill')).toContainText('Looking at Sketch 1');

      // Fit all re-frames after '-' key zoom-out and panning away, and fan buttons stay in bounds >= 24 px.
      await page.getByTestId('view-cube-fit').click();
      await page.waitForTimeout(300);
      const fitted = await settledCamera(() => harness.readHarnessState());
      await page.keyboard.press('-');
      await page.keyboard.press('-');
      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
      const moved = (await harness.readHarnessState()).camera;
      expect(moved.zoom).not.toBeCloseTo(fitted.zoom, 3);
      await page.getByTestId('view-cube-fit').click();
      await page.waitForTimeout(300);
      const refit = await settledCamera(() => harness.readHarnessState());
      expect(refit.zoom).toBeCloseTo(fitted.zoom, 3);
      expect(refit.target.x).toBeCloseTo(fitted.target.x, 3);
      expect(refit.target.y).toBeCloseTo(fitted.target.y, 3);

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
      }
    } finally {
      await driver.dispose();
    }
  });

  test('resizing across cover, inner, and desktop keeps the card inside the window and snaps on cover screen', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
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
      await driver.tap(await canvasOffsetOf(page, 'view-cube-face-front'));
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front ·/);
      if (start) {
        await page.setViewportSize(start);
        await expectCardInsideWindow(page);
      }
    } finally {
      await driver.dispose();
    }
  });
});
