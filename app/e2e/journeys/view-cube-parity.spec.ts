import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';
import {
  changedFrames,
  positionDistance,
  recordCameraFrames,
  settledCamera,
} from '../drivers/cameraFrames';
import type { CameraState } from '@3da/core';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
  );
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
  test('84 px cube with 6 fan buttons, no satellites or handle, snaps faces and Shift+face opposite', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      const cube = await box(page, 'view-cube');
      expect(Math.round(cube.width)).toBe(84);
      expect(Math.round(cube.height)).toBe(84);
      await expect(page.getByTestId('view-cube-face-top')).toHaveText('TOP');
      await expect(page.getByTestId('view-cube-face-front')).toHaveText('FRT');
      await expect(page.getByTestId('view-cube-face-right')).toHaveText('RGT');

      await expect(page.locator('[data-testid^="view-cube-sat-"]')).toHaveCount(0);
      await expect(page.getByTestId('view-cube-drag-handle')).toHaveCount(0);
      await expect(page.getByTestId('view-tools').locator('button')).toHaveCount(6);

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

      // Opposite faces remain reachable via Shift+click on visible cube faces.
      await page.getByTestId('view-cube-face-front').click({ modifiers: ['Shift'] });
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Back ·/);
    } finally {
      await driver.dispose();
    }
  });

  test('named-view snap animates and settles within the 200 ms snap', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const before = (await harness.readHarnessState()).camera;
      const frames = await recordCameraFrames(page, async () => {
        await page.getByTestId('view-cube-face-front').click();
      });
      const moves = changedFrames(frames);
      const last = moves.at(-1);
      if (!last) throw new Error('camera never moved');
      expect(moves.length).toBeGreaterThanOrEqual(2);
      const inBetween = moves.filter(
        (f) =>
          positionDistance(before, f.camera) > 1 && positionDistance(f.camera, last.camera) > 1,
      );
      expect(inBetween.length).toBeGreaterThan(0);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front ·/);
    } finally {
      await driver.dispose();
    }
  });

  test('reduced motion makes named-view snaps instant', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      const frames = await recordCameraFrames(page, async () => {
        await page.getByTestId('view-cube-face-front').click();
      });
      expect(changedFrames(frames)).toHaveLength(1);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front ·/);
    } finally {
      await driver.dispose();
    }
  });

  test('cube press under 4 px is a tap; a longer drag orbits instead', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const face = await canvasOffsetOf(page, 'view-cube-face-front');
      await driver.drag(face, { dx: face.dx + 3, dy: face.dy }, 3);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front ·/);

      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top ·/);
      const before = await settledCamera(() => harness.readHarnessState());
      const again = await canvasOffsetOf(page, 'view-cube-face-front');
      await driver.drag(again, { dx: again.dx + 6, dy: again.dy }, 3);
      const after = (await harness.readHarnessState()).camera;
      expect(positionChanged(before, after)).toBe(true);
      await expect(page.getByTestId('status-pill')).not.toHaveAttribute('data-view', /^Front ·/);
    } finally {
      await driver.dispose();
    }
  });

  test('cube drag orbits at the bottom-right corner without moving the card', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const vp = page.viewportSize();
      if (!vp) throw new Error('Missing viewport');
      const cardBefore = await box(page, 'view-cube-card');
      expect(cardBefore.x).toBeGreaterThan(vp.width / 2);
      expect(cardBefore.y).toBeGreaterThan(vp.height / 2);

      const camBefore = (await harness.readHarnessState()).camera;
      const cube = await canvasOffsetOf(page, 'view-cube');
      await driver.drag(cube, { dx: cube.dx + 90, dy: cube.dy + 40 }, 12);
      const cardAfterOrbit = await box(page, 'view-cube-card');
      expect(cardAfterOrbit).toEqual(cardBefore);
      const camAfterOrbit = (await harness.readHarnessState()).camera;
      expect(positionChanged(camBefore, camAfterOrbit)).toBe(true);
    } finally {
      await driver.dispose();
    }
  });

  test('resizing across cover, inner, and desktop sizes keeps the card inside the window', async ({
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
      if (start) {
        await page.setViewportSize(start);
        await expectCardInsideWindow(page);
      }
    } finally {
      await driver.dispose();
    }
  });

  test('the default card fits the cover screen and snaps on face tap', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 787 });
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expectCardInsideWindow(page);
      await driver.tap(await canvasOffsetOf(page, 'view-cube-face-front'));
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front ·/);
    } finally {
      await driver.dispose();
    }
  });

  test('cube edges are tinted by axis: X red, Y green, Z blue', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      const RED = 'rgb(229, 72, 77)';
      const GREEN = 'rgb(70, 167, 88)';
      const BLUE = 'rgb(62, 142, 247)';
      const borders = async (
        face: string,
      ): Promise<{ top: string; left: string; bottom: string; right: string }> =>
        page.getByTestId(`view-cube-face-${face}`).evaluate((el) => {
          const s = getComputedStyle(el);
          return {
            top: s.borderTopColor,
            left: s.borderLeftColor,
            bottom: s.borderBottomColor,
            right: s.borderRightColor,
          };
        });
      expect(await borders('front')).toEqual({ top: RED, bottom: RED, left: BLUE, right: BLUE });
      expect(await borders('right')).toEqual({
        top: GREEN,
        bottom: GREEN,
        left: BLUE,
        right: BLUE,
      });
      expect(await borders('top')).toEqual({ top: RED, bottom: RED, left: GREEN, right: GREEN });
    } finally {
      await driver.dispose();
    }
  });
});

test.describe('Fit all', () => {
  test('Fit all re-frames the sketch after zooming and panning away', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      await page.getByTestId('view-cube-fit').click();
      const fitted = await settledCamera(() => harness.readHarnessState());

      await page.getByTestId('view-cube-zoom-in').click();
      await page.getByTestId('view-cube-zoom-in').click();
      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 80, dy: 60 });
      const moved = (await harness.readHarnessState()).camera;
      expect(moved.zoom).not.toBeCloseTo(fitted.zoom, 3);
      expect(moved).not.toEqual(fitted);

      await page.getByTestId('view-cube-fit').click();
      const refit = await settledCamera(() => harness.readHarnessState());
      expect(refit.zoom).toBeCloseTo(fitted.zoom, 3);
      expect(refit.target.x).toBeCloseTo(fitted.target.x, 3);
      expect(refit.target.y).toBeCloseTo(fitted.target.y, 3);
      expect(refit.target.z).toBeCloseTo(fitted.target.z, 3);

      const vp = page.viewportSize();
      expect(vp).not.toBeNull();
      const fanIds = [
        'view-cube-look-at',
        'view-cube-home',
        'view-cube-fit',
        'view-cube-zoom-in',
        'view-cube-iso',
        'view-cube-roll-right',
      ];
      await expect(page.getByTestId('view-tools').locator('button')).toHaveCount(6);
      for (const id of fanIds) {
        const b = await box(page, id);
        expect(b.width).toBeGreaterThanOrEqual(24);
        expect(b.height).toBeGreaterThanOrEqual(24);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        if (vp) {
          expect(b.x + b.width).toBeLessThanOrEqual(vp.width);
          expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
        }
      }
      await page.getByTestId('view-cube-fit').dispatchEvent('pointerdown', { pointerId: 1 });
      await expect(page.getByTestId('status-pill')).toContainText('Fit all');
      await page.getByTestId('view-cube-fit').dispatchEvent('pointerup', { pointerId: 1 });
    } finally {
      await driver.dispose();
    }
  });
});
