import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';
import type { CameraState } from '@3da/core';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
  );
}

function upChanged(a: CameraState, b: CameraState): boolean {
  return a.up.x !== b.up.x || a.up.y !== b.up.y || a.up.z !== b.up.z;
}

async function resetReady(page: Page): Promise<ReturnType<typeof createHarnessClient>> {
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');
  await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');
  return harness;
}

async function afterSnap(page: Page): Promise<void> {
  await page.waitForTimeout(400);
}

const HELD_TOOL_NAMES = [
  /^\s*Fillet\s*$/i,
  /^\s*Chamfer\s*$/i,
  /^\s*Hole\s*$/i,
  /^\s*Combine\s*$/i,
];

test.describe('UI sweep: every control works or is held', () => {
  test('later and held tools are disabled or hidden', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expect(page.getByTestId('rail-construct')).toBeDisabled();
      await expect(page.getByTestId('rail-spline')).toBeDisabled();
      for (const name of HELD_TOOL_NAMES) {
        await expect(page.getByRole('button', { name })).toHaveCount(0);
      }

      await page.getByTestId('mode-menu-button').click();
      await expect(page.getByTestId('mode-option-assembly')).toBeDisabled();
      await page.getByTestId('mode-menu-button').click();

      await page.getByTestId('rail-more').click();
      await expect(page.getByTestId('more-command-search')).toBeDisabled();
      await expect(page.getByTestId('more-settings')).toBeDisabled();
      await expect(page.getByTestId('more-about')).toBeEnabled();
      await page.getByTestId('rail-more').click();

      await page.getByTestId('rail-finish-sketch').click();
      await afterSnap(page);
      await expect(page.getByTestId('rail-plane')).toBeDisabled();
      await expect(page.getByTestId('rail-axis')).toBeDisabled();
      await expect(page.getByTestId('rail-measure')).toBeDisabled();
      await expect(page.getByTestId('rail-move')).toBeDisabled();
      await expect(page.getByTestId('rail-extrude')).toBeEnabled();

      await page.getByTestId('rail-new-sketch').click();
      await expect(page.getByTestId('new-sketch-use-face')).toBeDisabled();
      await expect(page.getByTestId('new-sketch-add-plane')).toBeDisabled();
      await expect(page.getByTestId('new-sketch-plane-xy')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });

  test('view tools change the camera or show a pan hint', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const start = (await harness.readHarnessState()).camera;

      await page.getByTestId('view-cube-zoom-in').click();
      const zoomedIn = (await harness.readHarnessState()).camera;
      expect(zoomedIn.zoom).not.toBe(start.zoom);

      await page.getByTestId('view-cube-zoom-out').click();
      const zoomedOut = (await harness.readHarnessState()).camera;
      expect(zoomedOut.zoom).toBe(start.zoom);

      await page.getByTestId('view-cube-roll-left').click();
      await afterSnap(page);
      const rolled = (await harness.readHarnessState()).camera;
      expect(upChanged(start, rolled)).toBe(true);

      await page.getByTestId('view-cube-pan').click();
      await expect(page.getByTestId('toast-bar')).toContainText('Pan with two fingers');

      await page.getByTestId('view-cube-face-front').click();
      await afterSnap(page);
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      await expect(page.getByTestId('view-status')).toContainText('Front');

      await page.getByTestId('view-cube-look-at').click();
      await afterSnap(page);
      await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');

      await page.getByTestId('view-cube-face-front').click();
      await afterSnap(page);
      const offHome = (await harness.readHarnessState()).camera;
      await page.getByTestId('view-cube-home').click();
      await afterSnap(page);
      const atHome = (await harness.readHarnessState()).camera;
      expect(positionChanged(offHome, atHome)).toBe(true);
      await expect(page.getByTestId('view-status')).toContainText('Top');
    } finally {
      await driver.dispose();
    }
  });

  test('mode menu switches Sketch, 3D view, and Model', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await page.getByTestId('mode-menu-button').click();
      await page.getByTestId('mode-option-3d-view').click();
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');

      await page.getByTestId('mode-menu-button').click();
      await page.getByTestId('mode-option-model').click();
      await expect(page.getByTestId('mode-menu-button')).toContainText('MODEL');

      await page.getByTestId('mode-menu-button').click();
      await page.getByTestId('mode-option-sketch').click();
      await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');
    } finally {
      await driver.dispose();
    }
  });
});
