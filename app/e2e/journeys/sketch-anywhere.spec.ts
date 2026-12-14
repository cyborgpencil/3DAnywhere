import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.SKETCH_ANYWHERE_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function openOutliner(page: Page): Promise<void> {
  if (!(await page.getByTestId('outliner-panel').isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
}

async function closeOutliner(page: Page): Promise<void> {
  if (await page.getByTestId('outliner-panel').isVisible()) {
    await page.getByTestId('outliner-close').click();
  }
}

async function seedSolidScene(
  page: Page,
  driver: InputDriver,
): Promise<{
  readonly firstSketchId: string;
  readonly solidCount: string;
}> {
  // Draw an initial rectangle on XY and extrude 10 mm so a solid face exists.
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -70, dy: 45 });
  await driver.tap({ dx: 20, dy: -25 });
  await page.getByTestId('tool-popup-apply').click();

  const doc = await createHarnessClient(page).readDocument();
  const firstSketchId = doc.activeSketchId ?? 'sketch-1';

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect
    .poll(
      async () =>
        Number(
          (await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')) ?? '0',
        ),
      { timeout: 60_000 },
    )
    .toBeGreaterThanOrEqual(1);
  const solidCount =
    (await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')) ?? '1';

  // Add an offset construction plane via Outliner so tier-2 existing plane exists.
  await openOutliner(page);
  await page.getByTestId('outliner-construct').click();
  await page.getByTestId('outliner-add-plane').click();
  await expect(page.getByTestId('add-plane-panel')).toBeVisible();
  await page.getByTestId('add-plane-offset-input').fill('25');
  await page.getByTestId('add-plane-apply').click();
  await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);
  await closeOutliner(page);

  // Add a second reference sketch off to the right so other-sketch visibility is also exercised.
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-sketch').click();
  await page.getByTestId('rail-new-sketch').click();
  await page.getByTestId('new-sketch-plane-xy').click();
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: 65, dy: 15 });
  await driver.tap({ dx: 110, dy: -15 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();

  return { firstSketchId, solidCount };
}

test.describe('Sketch Anywhere (Phase A)', () => {
  test('desktop-mouse: sketch anytime from Part (R), keep all objects visible, auto-pick face/ground/view planes, and change plane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only.');
    test.setTimeout(240_000);

    await gotoApp(page);
    page.setDefaultTimeout(15_000);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      const { firstSketchId, solidCount } = await seedSolidScene(page, driver);

      const canvas = page.getByTestId('world-view-canvas');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await expect(page.getByTestId('rail-part-sketch')).toBeVisible();

      // 1. Start Rectangle directly from Part mode via shortcut R -> no plane-picking dialog!
      await page.keyboard.press('r');
      await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
      await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('sketch-anywhere-strip')).toBeVisible();
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveAttribute('data-solid-count', solidCount);
      await expect(canvas).toHaveAttribute('data-ghost-solids', solidCount);
      await saveShot(page, 'app-01.png');

      // 2. Tap on the extruded solid top face -> auto-creates a face-linked sketch & starts drawing.
      await driver.tap({ dx: -25, dy: -22 });
      await expect(page.getByTestId('sketch-plane-strip')).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('sketch-plane-strip')).toContainText('Extrude 1');
      await driver.tap({ dx: -5, dy: 5 });
      await page.getByTestId('tool-popup-apply').click();
      await expect(canvas).toHaveAttribute('data-ghost-solids', solidCount);
      await saveShot(page, 'app-02.png');

      // 3. Explicit plane change from top-left strip + Outliner + right-click menu.
      await page.getByTestId('sketch-plane-change').click();
      await expect(page.getByTestId('new-sketch-panel')).toContainText('Change sketch plane');
      await expect(page.getByTestId('new-sketch-view-plane')).toBeEnabled();
      await saveShot(page, 'app-03.png');
      await page.getByTestId('new-sketch-view-plane').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('sketch-plane-strip')).toContainText('View plane');

      // Outliner row Change sketch plane… opens Change-plane picker for that sketch.
      await openOutliner(page);
      await page.getByTestId(`outliner-more-${firstSketchId}`).click();
      await expect(page.getByTestId(`outliner-change-plane-${firstSketchId}`)).toBeVisible();
      await page.getByTestId(`outliner-change-plane-${firstSketchId}`).click();
      await expect(page.getByTestId('new-sketch-panel')).toContainText('Change sketch plane');
      await page.keyboard.press('Escape');
      await closeOutliner(page);

      // Canvas right-click context menu also offers Change sketch plane… in Sketch mode.
      const box = await canvas.boundingBox();
      if (!box) throw new Error('world-view-canvas missing boundingBox');
      await page.mouse.click(box.x + box.width * 0.72, box.y + box.height * 0.25, {
        button: 'right',
      });
      await expect(page.getByTestId('canvas-ctx-change-plane')).toBeVisible();
      await page.keyboard.press('Escape');

      // 4. Typed-input Apply fallback without tapping: switch back to Part, press L, tap Escape.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.keyboard.press('l');
      await expect(page.getByTestId('sketch-anywhere-strip')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: Part Sketch flyout enters Sketch Anywhere cleanly and strip stays left of crease', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch only.');
    test.setTimeout(240_000);

    await gotoApp(page);
    page.setDefaultTimeout(15_000);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      const { solidCount } = await seedSolidScene(page, driver);

      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await page.getByTestId('rail-part-sketch').tap();
      await expect(page.getByTestId('part-sketch-flyout')).toBeVisible();
      await page.getByTestId('part-sketch-rect').tap();

      await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
      await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);

      const strip = page.getByTestId('sketch-anywhere-strip');
      await expect(strip).toBeVisible();
      const stripBox = await strip.boundingBox();
      expect(stripBox).not.toBeNull();
      if (stripBox) {
        expect(stripBox.x + stripBox.width).toBeLessThanOrEqual(376);
      }
      const pickBtn = page.getByTestId('sketch-anywhere-pick-plane');
      const pickBox = await pickBtn.boundingBox();
      expect(pickBox && pickBox.height >= 44).toBe(true);
      await saveShot(page, 'app-04.png');

      // Tap ground area (below the solid) -> resolves Ground (XY) & draws.
      await driver.tap({ dx: 0, dy: 120 });
      await driver.tap({ dx: 50, dy: 90 });
      await page.getByTestId('tool-popup-apply').tap();
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-ghost-solids',
        solidCount,
      );
    } finally {
      await driver.dispose();
    }
  });
});
