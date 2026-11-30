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
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  return harness;
}

async function afterSnap(page: Page): Promise<void> {
  await page.waitForTimeout(400);
}

test.describe('UI sweep: every control works or is held', () => {
  test('later and held tools are disabled as expected', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expect(page.getByTestId('rail-construct')).toBeDisabled();
      await expect(page.getByTestId('rail-spline')).toBeDisabled();
      await expect(page.getByTestId('rail-move')).toBeDisabled();
      await expect(page.getByTestId('rail-rotate')).toBeDisabled();
      await expect(page.getByTestId('rail-scale')).toBeDisabled();
      await expect(page.getByTestId('rail-measure')).toBeDisabled();
      await expect(page.getByTestId('rail-node')).toBeEnabled();
      await expect(page.getByTestId('rail-select')).toBeEnabled();

      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-command-search')).toBeDisabled();
      await expect(page.getByTestId('settings-about')).toBeEnabled();
      await page.getByTestId('rail-settings').click();

      await page.getByTestId('mode-part').click();
      await afterSnap(page);
      await expect(page.getByTestId('rail-part-extrude')).toBeDisabled();
      for (const name of ['revolve', 'fillet', 'chamfer', 'hole', 'shell', 'boolean', 'pattern']) {
        await expect(page.getByTestId(`rail-part-${name}`)).toBeDisabled();
      }

      await page.getByTestId('bottom-tab-add').click();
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
      await expect(page.getByTestId('status-pill')).toContainText('Pan: two fingers');

      await page.getByTestId('view-cube-face-front').click();
      await afterSnap(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front/);

      await page.getByTestId('view-cube-look-at').click();
      await afterSnap(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      await page.getByTestId('view-cube-face-front').click();
      await afterSnap(page);
      const offHome = (await harness.readHarnessState()).camera;
      await page.getByTestId('view-cube-home').click();
      await afterSnap(page);
      const atHome = (await harness.readHarnessState()).camera;
      expect(positionChanged(offHome, atHome)).toBe(true);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
    } finally {
      await driver.dispose();
    }
  });

  test('Sketch / Part toggle switches modes', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expect(page.getByTestId('mode-sketch')).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('mode-part')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await expect(page.getByTestId('rail-part-extrude')).toBeVisible();

      await page.getByTestId('mode-sketch').click();
      await expect(page.getByTestId('mode-sketch')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('rail-tool-sketch.line')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });
});
