import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const SHOT_DIR = process.env.SKETCH_PLANE_RAIL_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

function trackPageErrors(page: Page): () => void {
  const errors: string[] = [];
  const onConsole = (msg: ConsoleMessage): void => {
    if (msg.type() === 'error') errors.push(msg.text());
  };
  const onPageError = (err: Error): void => {
    errors.push(err.message);
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  return () => {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    expect(errors).toEqual([]);
  };
}

async function expectNoFloatingPlaneBoxes(page: Page): Promise<void> {
  await expect(page.getByTestId('sketch-plane-strip')).toHaveCount(0);
  await expect(page.getByTestId('sketch-anywhere-strip')).toHaveCount(0);
}

async function expectPlaneButtonBelowNewSketch(page: Page): Promise<void> {
  const newSketchBox = await page.getByTestId('rail-new-sketch').boundingBox();
  const planeBox = await page.getByTestId('rail-sketch-plane').boundingBox();
  const nodeBox = await page.getByTestId('rail-tool-sketch.node').boundingBox();
  expect(newSketchBox).not.toBeNull();
  expect(planeBox).not.toBeNull();
  expect(nodeBox).not.toBeNull();
  if (newSketchBox && planeBox && nodeBox) {
    expect(planeBox.y).toBeGreaterThanOrEqual(newSketchBox.y + newSketchBox.height - 2);
    expect(planeBox.y + planeBox.height).toBeLessThanOrEqual(nodeBox.y + 2);
  }
}

test.describe('Left-Rail Sketch Plane Icon and Flyout', () => {
  test('desktop-mouse: hides both floating plane boxes and exposes all plane controls in left-rail flyout', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    // 1. Auto/idle Draw state: no floating lower-left box; rail button shows Auto directly under New sketch.
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await expectNoFloatingPlaneBoxes(page);
    await expectPlaneButtonBelowNewSketch(page);
    const planeBtn = page.getByTestId('rail-sketch-plane');
    await expect(planeBtn).toBeVisible();
    await expect(planeBtn).toContainText('Auto');

    await planeBtn.click();
    const flyout = page.getByTestId('sketch-plane-flyout');
    await expect(flyout).toBeVisible();
    await expect(page.getByTestId('sketch-plane-auto')).toBeVisible();
    await expect(page.getByTestId('sketch-anywhere-pick-plane')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-quick-xy')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-quick-xz')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-quick-yz')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-3d')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-look-at')).toHaveCount(0);
    await expect(page.getByTestId('sketch-plane-finish')).toHaveCount(0);
    await saveShot(page, 'desktop-01-auto-flyout.png');

    // Escape closes cleanly without sticking open.
    await page.keyboard.press('Escape');
    await expect(flyout).toHaveCount(0);

    // Re-open and pick quick XZ -> creates XZ sketch, updates label to XZ, closes flyout, still no floating box.
    await planeBtn.click();
    await page.getByTestId('sketch-plane-quick-xz').click();
    await expect(flyout).toHaveCount(0);
    await expectNoFloatingPlaneBoxes(page);
    await expect(planeBtn).toContainText('XZ');
    await expect(planeBtn).toHaveAttribute('data-plane-label', /XZ Plane/);

    // 2. Active sketch flyout exposes Look at plane, Change…, XY/XZ/YZ, 3D Sketch, and Finish.
    await planeBtn.click();
    await expect(flyout).toBeVisible();
    await expect(page.getByTestId('sketch-plane-auto')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-change')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-look-at')).toBeVisible();
    await expect(page.getByTestId('sketch-plane-finish')).toBeVisible();
    await saveShot(page, 'desktop-02-active-xz-flyout.png');

    // Outside click dismisses cleanly.
    await page.mouse.click(700, 320);
    await expect(flyout).toHaveCount(0);

    // Look at plane action executes and closes flyout.
    await planeBtn.click();
    await page.getByTestId('sketch-plane-look-at').click();
    await expect(flyout).toHaveCount(0);

    // Quick XY switches base plane to XY and closes flyout.
    await planeBtn.click();
    await page.getByTestId('sketch-plane-quick-xy').click();
    await expect(flyout).toHaveCount(0);
    await expect(planeBtn).toContainText('XY');

    // Finish closes active sketch -> back to Auto and sends sketch to 2D folder.
    await planeBtn.click();
    await page.getByTestId('sketch-plane-finish').click();
    await expect(flyout).toHaveCount(0);
    await expect(planeBtn).toContainText('Auto');
    await expectNoFloatingPlaneBoxes(page);

    // 3D Sketch launch from flyout sets label to 3D and opens 3D HUD.
    await planeBtn.click();
    await page.getByTestId('sketch-plane-3d').click();
    await expect(flyout).toHaveCount(0);
    await expect(page.getByTestId('sketch-3d-strip')).toBeVisible({ timeout: 20_000 });
    await expect(planeBtn).toContainText('3D');
    await expectNoFloatingPlaneBoxes(page);
    await saveShot(page, 'desktop-03-3d-sketch.png');

    assertNoErrors();
  });

  test('inner-screen-touch: crease-safe flyout, >= 44px touch targets, and outside tap dismissal', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expectNoFloatingPlaneBoxes(page);
    await expectPlaneButtonBelowNewSketch(page);

    const planeBtn = page.getByTestId('rail-sketch-plane');
    await expect(planeBtn).toContainText('XY');
    await planeBtn.tap();

    const flyout = page.getByTestId('sketch-plane-flyout');
    await expect(flyout).toBeVisible();
    const flyoutBox = await flyout.boundingBox();
    expect(flyoutBox).not.toBeNull();
    if (flyoutBox) {
      expect(flyoutBox.x + flyoutBox.width).toBeLessThanOrEqual(376);
    }

    const btnSizes = await flyout.locator('button').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.getAttribute('data-testid'), w: r.width, h: r.height };
      }),
    );
    expect(btnSizes.length).toBeGreaterThanOrEqual(7);
    for (const btn of btnSizes) {
      expect(btn.w, `${String(btn.id)} width`).toBeGreaterThanOrEqual(44);
      expect(btn.h, `${String(btn.id)} height`).toBeGreaterThanOrEqual(44);
    }
    await saveShot(page, 'inner-01-active-flyout.png');

    // Outside tap dismisses flyout cleanly.
    await page.touchscreen.tap(520, 320);
    await expect(flyout).toHaveCount(0);

    // Quick XZ tap switches plane cleanly.
    await planeBtn.tap();
    await page.getByTestId('sketch-plane-quick-xz').tap();
    await expect(flyout).toHaveCount(0);
    await expect(planeBtn).toContainText('XZ');
    await expectNoFloatingPlaneBoxes(page);

    assertNoErrors();
  });
});
