import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import { createHarnessClient, createInputDriver, gotoApp, type HarnessClient } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const SHOT_DIR = process.env.UNIT_TOGGLE_SHOT_DIR ?? '';

type Vec3 = { readonly x: number; readonly y: number; readonly z: number };
type Box3 = { readonly min: Vec3; readonly max: Vec3 };

async function vertexClickPoint(
  page: Page,
  harness: HarnessClient,
  pick: (box: Box3) => Vec3,
): Promise<{ readonly x: number; readonly y: number }> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const worldCanvas = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !worldCanvas) throw new Error('missing extruded shape or world-view-canvas');
  const view = { width: worldCanvas.width, height: worldCanvas.height };
  const box = shape.boundingBoxMm;
  const vertex = projectWorldToScreen(pick(box), snap.camera, view);
  const centre = projectWorldToScreen(
    {
      x: (box.min.x + box.max.x) / 2,
      y: (box.min.y + box.max.y) / 2,
      z: (box.min.z + box.max.z) / 2,
    },
    snap.camera,
    view,
  );
  const len = Math.hypot(centre.x - vertex.x, centre.y - vertex.y) || 1;
  return {
    x: worldCanvas.x + vertex.x + ((centre.x - vertex.x) / len) * 3,
    y: worldCanvas.y + vertex.y + ((centre.y - vertex.y) / len) * 3,
  };
}

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

test.use({ actionTimeout: 15_000 });

test.describe('Right-rail mm/in unit toggle with real-time panel updates', () => {
  test('desktop-mouse: right-rail toggle updates SnapMenu, Settings, Sketch, Part, ParamAddon, Measure live and persists', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      const railToggle = page.getByTestId('rail-units-toggle');
      await expect(railToggle).toBeVisible();
      await expect(railToggle).toHaveAttribute('data-unit', 'mm');
      await expect(railToggle).toHaveAttribute('aria-pressed', 'false');

      const toggleBox = await railToggle.boundingBox();
      if (!toggleBox) throw new Error('Missing bounding box on rail-units-toggle');
      expect(toggleBox.width).toBeGreaterThanOrEqual(24);
      expect(toggleBox.height).toBeGreaterThanOrEqual(24);
      expect(toggleBox.y + toggleBox.height).toBeLessThanOrEqual(720);

      const railScroll = await page.locator('nav.rail--right').evaluate((el) => ({
        clientHeight: el.clientHeight,
        scrollHeight: el.scrollHeight,
      }));
      expect(railScroll.scrollHeight).toBeLessThanOrEqual(railScroll.clientHeight + 1);

      // Move pointer on canvas to verify cursor readout updates live mm <-> in.
      const canvasBox = await page.getByTestId('app-canvas').boundingBox();
      if (!canvasBox) throw new Error('Missing app-canvas');
      await page.mouse.move(
        canvasBox.x + canvasBox.width * 0.45,
        canvasBox.y + canvasBox.height * 0.45,
      );
      await expect(page.getByTestId('cursor-readout')).toContainText('mm');

      // Open SnapMenu and toggle mm -> in without closing it.
      await page.getByTestId('rail-snap').click();
      await expect(page.getByTestId('snap-menu')).toBeVisible();
      await expect(page.getByTestId('snap-grid-size')).toContainText('5');
      await expect(page.getByTestId('snap-grid-size')).toContainText('mm');
      await saveShot(page, 'app-01-desktop-mm.png');

      await railToggle.click();
      await expect(railToggle).toHaveAttribute('data-unit', 'in');
      await expect(railToggle).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('snap-menu')).toBeVisible();
      await expect(page.getByTestId('snap-grid-size')).toContainText('0.197');
      await expect(page.getByTestId('snap-grid-size')).toContainText('in');
      await page.keyboard.press('Escape');
      await page.mouse.move(
        canvasBox.x + canvasBox.width * 0.45,
        canvasBox.y + canvasBox.height * 0.45,
      );
      await expect(page.getByTestId('cursor-readout')).toContainText('in');

      // Settings › Units stays bidirectionally synced.
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await expect(page.getByTestId('settings-units')).toContainText('in');
      await page.getByTestId('settings-units').click();
      await expect(railToggle).toHaveAttribute('data-unit', 'mm');
      await expect(page.getByTestId('settings-units')).toContainText('mm');
      await page.keyboard.press('Escape');

      // Sketch rectangle ToolPopup updates units live without losing geometry.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -60, dy: 40 });
      await driver.tap({ dx: 60, dy: -40 });
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('tool-popup')).toContainText('mm');
      await railToggle.click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('tool-popup')).toContainText('in');
      await railToggle.click();
      await expect(page.getByTestId('tool-popup')).toContainText('mm');
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-select').click();

      // Switch to Part mode and open Parametric Enclosure to verify live fields, Cut List & BOM.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-panel')).toContainText('mm');
      await railToggle.click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('extrude-panel')).toContainText('in');
      await railToggle.click();
      await expect(page.getByTestId('extrude-panel')).toContainText('mm');
      await harness.startKernel();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);
      await settledCamera(() => harness.readHarnessState());

      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-param-addon').click();
      await expect(page.getByTestId('param-addon-panel')).toBeVisible();
      await page.getByTestId('param-addon-def-parametric-enclosure').click();
      await page.getByTestId('param-addon-configure').click();
      await expect(page.getByTestId('enclosure-outputs-panel')).toBeVisible();

      const wField = page.getByTestId('param-addon-field-W');
      const tField = page.getByTestId('param-addon-field-t');
      await expect(wField).toHaveValue('700');
      await expect(tField).toHaveValue('18.26');
      await page.getByTestId('enclosure-tab-cutlist').click();
      await expect(page.getByTestId('enclosure-cutlist-table')).toContainText('mm');

      await railToggle.click();
      await expect(page.getByTestId('param-addon-panel')).toBeVisible();
      const wInches = Number(await wField.inputValue());
      expect(wInches).toBeCloseTo(700 / 25.4, 2);
      const tInches = Number(await tField.inputValue());
      expect(tInches).toBeCloseTo(18.26 / 25.4, 2);
      await expect(page.getByTestId('param-addon-field-units')).toHaveValue('in');
      await expect(page.getByTestId('enclosure-cutlist-table')).toContainText('in');
      await expect(page.getByTestId('enclosure-door-preview')).toContainText('in');
      await page.getByTestId('enclosure-tab-bom').click();
      await expect(page.getByTestId('enclosure-bom-panel')).toContainText('in');
      await saveShot(page, 'app-02-desktop-in.png');

      // Round-trip back to mm must keep exact canonical values (no rounding drift).
      await railToggle.click();
      await expect(wField).toHaveValue('700');
      await expect(tField).toHaveValue('18.26');
      await page.getByTestId('param-addon-close').click();

      // Open Measure tool + two-point vertex measurement updates live in <-> mm.
      await railToggle.click();
      await page.getByTestId('rail-measure').click();
      await expect(page.getByTestId('measure-card')).toBeVisible();
      await page.getByTestId('measure-mode-two-point').click();
      const pa = await vertexClickPoint(page, harness, (b) => ({
        x: b.min.x,
        y: b.min.y,
        z: b.max.z,
      }));
      await page.mouse.click(pa.x, pa.y);
      const pb = await vertexClickPoint(page, harness, (b) => ({
        x: b.max.x,
        y: b.max.y,
        z: b.max.z,
      }));
      await page.mouse.click(pb.x, pb.y);
      await expect(page.getByTestId('measure-card-distance')).toContainText('in');
      await saveShot(page, 'app-03-desktop-measure-snap-in.png');
      await railToggle.click();
      await expect(page.getByTestId('measure-card-distance')).toContainText('mm');

      // Unit preference persists across reload.
      await railToggle.click();
      await expect(railToggle).toHaveAttribute('data-unit', 'in');
      await harness.saveAcknowledged();
      await page.reload();
      await expect(page.getByTestId('rail-units-toggle')).toHaveAttribute('data-unit', 'in');
      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: 44px crease-safe right-rail toggle updates open popups live', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(120_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    const railToggle = page.getByTestId('rail-units-toggle');
    await expect(railToggle).toBeVisible();
    const box = await railToggle.boundingBox();
    if (!box) throw new Error('Missing bounding box on rail-units-toggle');
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(376);

    const railScroll = await page.locator('nav.rail--right').evaluate((el) => ({
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
    }));
    expect(railScroll.scrollHeight).toBeLessThanOrEqual(railScroll.clientHeight + 1);

    await page.getByTestId('rail-snap').tap();
    await expect(page.getByTestId('snap-menu')).toBeVisible();
    await railToggle.tap();
    await expect(railToggle).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('snap-menu')).toBeVisible();
    await expect(page.getByTestId('snap-grid-size')).toContainText('in');
    await page.getByTestId('snap-menu-close').tap();

    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-part').tap();
    await page.getByTestId('rail-part-more').tap();
    await page.getByTestId('part-more-param-addon').tap();
    await page.getByTestId('param-addon-def-parametric-enclosure').tap();
    await page.getByTestId('param-addon-configure').tap();
    await expect(page.getByTestId('param-addon-field-W')).not.toHaveValue('700');
    await saveShot(page, 'app-04-inner-in.png');

    await railToggle.tap();
    await expect(railToggle).toHaveAttribute('data-unit', 'mm');
    await expect(page.getByTestId('param-addon-field-W')).toHaveValue('700');
  });
});
