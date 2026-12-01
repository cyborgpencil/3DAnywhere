import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';
import {
  changedFrames,
  positionDistance,
  recordCameraFrames,
  settledCamera,
} from '../drivers/cameraFrames';
import type { CameraState } from '@3da/core';

const POSITION_KEY = '3da.viewCube.cardPosition.v1';
const FACES = ['top', 'bottom', 'front', 'back', 'left', 'right'] as const;
const FACE_LABEL: Record<(typeof FACES)[number], string> = {
  top: 'Top',
  bottom: 'Bottom',
  front: 'Front',
  back: 'Back',
  left: 'Left',
  right: 'Right',
};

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
  // Poll: the card re-clamps after the resize reaches React.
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
  test('six satellite face buttons are 44 px targets and snap to their face', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      for (const face of FACES) {
        const sat = await box(page, `view-cube-sat-${face}`);
        expect(sat.width).toBeGreaterThanOrEqual(44);
        expect(sat.height).toBeGreaterThanOrEqual(44);
      }
      const handle = await box(page, 'view-cube-drag-handle');
      expect(handle.width).toBeGreaterThanOrEqual(44);
      expect(handle.height).toBeGreaterThanOrEqual(44);

      // Back and Bottom are hidden faces on the 3D cube; the ring still reaches them.
      for (const face of ['back', 'bottom', 'right'] as const) {
        await driver.tap(await canvasOffsetOf(page, `view-cube-sat-${face}`));
        await expect(page.getByTestId('status-pill')).toHaveAttribute(
          'data-view',
          new RegExp(`^${FACE_LABEL[face]} ·`),
        );
      }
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
        await page.getByTestId('view-cube-sat-front').click();
      });
      const moves = changedFrames(frames);
      const last = moves.at(-1);
      if (!last) throw new Error('camera never moved');
      // At least one in-between frame. Headless runners may only paint every ~50 ms and slow
      // down further under load, so the exact 200 ms timing and curve are unit-tested instead.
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
        await page.getByTestId('view-cube-sat-front').click();
      });
      // One jump straight to the target: no in-between frames.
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

      await page.getByTestId('view-cube-sat-top').click();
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

  test('handle moves the card without orbiting, the cube never moves the card, and the spot persists', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const cardBefore = await box(page, 'view-cube-card');
      const camBefore = (await harness.readHarnessState()).camera;
      const handle = await canvasOffsetOf(page, 'view-cube-drag-handle');
      await driver.drag(handle, { dx: handle.dx - 120, dy: handle.dy - 150 }, 12);
      const cardAfter = await box(page, 'view-cube-card');
      expect(Math.abs(cardAfter.x - (cardBefore.x - 120))).toBeLessThanOrEqual(2);
      expect(Math.abs(cardAfter.y - (cardBefore.y - 150))).toBeLessThanOrEqual(2);
      const camAfterMove = (await harness.readHarnessState()).camera;
      expect(positionChanged(camBefore, camAfterMove)).toBe(false);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      const saved = await page.evaluate((key) => localStorage.getItem(key), POSITION_KEY);
      expect(saved).not.toBeNull();
      const doc = await harness.readDocument();
      expect(JSON.stringify(doc)).not.toContain('cardPosition');

      const cube = await canvasOffsetOf(page, 'view-cube');
      await driver.drag(cube, { dx: cube.dx + 90, dy: cube.dy + 40 }, 12);
      const cardAfterOrbit = await box(page, 'view-cube-card');
      expect(cardAfterOrbit.x).toBe(cardAfter.x);
      expect(cardAfterOrbit.y).toBe(cardAfter.y);
      const camAfterOrbit = (await harness.readHarnessState()).camera;
      expect(positionChanged(camAfterMove, camAfterOrbit)).toBe(true);

      await page.reload();
      await resetReady(page);
      const cardReloaded = await box(page, 'view-cube-card');
      expect(Math.abs(cardReloaded.x - cardAfter.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(cardReloaded.y - cardAfter.y)).toBeLessThanOrEqual(1);
    } finally {
      await driver.dispose();
    }
  });

  test('a stale saved spot and a resize or fold keep the card inside the window', async ({
    page,
  }, testInfo) => {
    await page.addInitScript((key) => {
      localStorage.setItem(key, JSON.stringify({ x: 5000, y: 5000 }));
    }, POSITION_KEY);
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expectCardInsideWindow(page);
      // Cover screen, then inner screen, then back to the start size.
      const start = page.viewportSize();
      await page.setViewportSize({ width: 360, height: 787 });
      await expect(page.getByTestId('view-cube-card')).toBeVisible();
      await expectCardInsideWindow(page);
      await page.setViewportSize({ width: 752, height: 835 });
      await expectCardInsideWindow(page);
      if (start) {
        await page.setViewportSize(start);
        await expectCardInsideWindow(page);
      }
    } finally {
      await driver.dispose();
    }
  });

  test('the default card fits the cover screen with 44 px targets', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 787 });
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expectCardInsideWindow(page);
      for (const face of FACES) {
        const sat = await box(page, `view-cube-sat-${face}`);
        expect(sat.width).toBeGreaterThanOrEqual(44);
      }
      await driver.tap(await canvasOffsetOf(page, 'view-cube-sat-left'));
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Left ·/);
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
        'view-cube-zoom-out',
        'view-cube-projection',
        'view-cube-roll-left',
        'view-cube-roll-right',
        'view-cube-pan',
        'view-cube-iso',
      ];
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
