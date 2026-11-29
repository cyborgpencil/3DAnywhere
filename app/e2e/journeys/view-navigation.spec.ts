import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';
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
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;
  return {
    dx: Math.round(target.x + target.width / 2 - cx + (inset.dx ?? 0)),
    dy: Math.round(target.y + target.height / 2 - cy + (inset.dy ?? 0)),
  };
}

async function resetReady(page: Page): Promise<ReturnType<typeof createHarnessClient>> {
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');
  await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');
  return harness;
}

test.describe('view navigation: orbit, cube, and projection', () => {
  test('empty-space orbit leaves sketch-normal and a second drag still orbits', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const before = (await harness.readHarnessState()).camera;
      await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
      const mid = (await harness.readHarnessState()).camera;
      expect(positionChanged(before, mid)).toBe(true);
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      await driver.viewOrbit({ dx: -40, dy: 80 }, { dx: -120, dy: 40 }, 12);
      const after = (await harness.readHarnessState()).camera;
      expect(positionChanged(mid, after)).toBe(true);
    } finally {
      await driver.dispose();
    }
  });

  test('projection toggle changes camera.projection from sketch and from 3D', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      expect((await harness.readHarnessState()).camera.projection).toBe('orthographic');
      await page.getByTestId('view-cube-projection').click();
      const fromSketch = (await harness.readHarnessState()).camera;
      expect(fromSketch.projection).toBe('perspective');
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      await page.getByTestId('view-cube-projection').click();
      expect((await harness.readHarnessState()).camera.projection).toBe('orthographic');
      await page.getByTestId('view-cube-corner-iso-ne').click();
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      const before = (await harness.readHarnessState()).camera.projection;
      await page.getByTestId('view-cube-projection').click();
      expect((await harness.readHarnessState()).camera.projection).not.toBe(before);
    } finally {
      await driver.dispose();
    }
  });

  test('tapping a view-cube face animates then settles on that view', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const before = (await harness.readHarnessState()).camera;
      await page.getByTestId('view-cube-face-front').click();
      const samples: CameraState[] = [before];
      for (let i = 0; i < 18; i += 1) {
        samples.push((await harness.readHarnessState()).camera);
        await page.waitForTimeout(20);
      }
      const moved = samples.filter((sample, index) => {
        const previous = samples[index - 1];
        return previous !== undefined && positionChanged(sample, previous);
      });
      expect(moved.length).toBeGreaterThan(1);
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      await expect(page.getByTestId('view-status')).toContainText('Front');
      const after = (await harness.readHarnessState()).camera;
      expect(positionChanged(before, after)).toBe(true);
    } finally {
      await driver.dispose();
    }
  });

  test('dragging the view cube orbits the camera', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const from = await canvasOffsetOf(page, 'view-cube');
      const before = (await harness.readHarnessState()).camera;
      await driver.drag(from, { dx: from.dx + 140, dy: from.dy + 80 }, 16);
      const after = (await harness.readHarnessState()).camera;
      expect(positionChanged(before, after)).toBe(true);
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
    } finally {
      await driver.dispose();
    }
  });

  test('view tools live on the top rail, not beside the cube', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      const projection = page.getByTestId('top-rail').getByTestId('view-cube-projection');
      await expect(projection).toBeVisible();
      await expect(page.getByTestId('view-tools')).toBeVisible();
      await expect(page.getByTestId('view-cube').getByTestId('view-cube-projection')).toHaveCount(
        0,
      );
    } finally {
      await driver.dispose();
    }
  });
});
