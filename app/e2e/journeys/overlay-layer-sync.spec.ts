import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.OVERLAY_LAYER_SHOT_DIR ?? '';

function hooksEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramHooks', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function readAnchor(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const el = page.getByTestId(testId);
  const [x, y] = await Promise.all([
    el.getAttribute('data-anchor-x'),
    el.getAttribute('data-anchor-y'),
  ]);
  return { x: Number(x), y: Number(y) };
}

async function lockTopOrthoView(page: Page): Promise<void> {
  await page.getByTestId('view-cube-ortho').click();
  const cubeCard = page.getByTestId('view-cube-card');
  await expect(cubeCard).toHaveAttribute('data-projection', 'ortho');
  await page.getByTestId('view-cube-face-top').click();
  if ((await cubeCard.getAttribute('data-view-locked')) !== 'top') {
    await page.getByTestId('view-cube-face-top').click();
  }
  await expect(cubeCard).toHaveAttribute('data-view-locked', 'top');
  await expect(cubeCard).toHaveAttribute('data-projection', 'ortho');
}

async function readFirstPathOrigin(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const d = (await page.getByTestId(testId).locator('path').first().getAttribute('d')) ?? '';
  const m = /M(-?[\d.]+)\s+(-?[\d.]+)/.exec(d);
  if (!m) return { x: Number.NaN, y: Number.NaN };
  return { x: Number(m[1]), y: Number(m[2]) };
}

test.use({ actionTimeout: 15_000 });

test.describe('Provider-scoped ViewportOverlayLayer camera sync', () => {
  test('desktop: hosts hook callouts inside viewport-overlay-layer and tracks pan, zoom, and Top-locked Ortho across overlays', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, hooksEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // 1. Hook callouts portal into viewport-overlay-layer and track pan, zoom, Top-locked Ortho
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-hook').click();
    await page.getByTestId('param-addon-configure').click();

    const layer = page.getByTestId('viewport-overlay-layer');
    await expect(layer).toBeVisible();
    await expect(layer.getByTestId('hook-ghost-callout-overlay')).toBeVisible();

    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('Missing world-view-canvas bounding box');
    const dragX = canvasBox.x + canvasBox.width * 0.72;
    const dragY = canvasBox.y + canvasBox.height * 0.5;

    const spine0 = await readAnchor(page, 'hook-callout-spine');
    await page.keyboard.down('Shift');
    await page.mouse.move(dragX, dragY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(dragX + 85, dragY + 45, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await expect
      .poll(async () => {
        const cur = await readAnchor(page, 'hook-callout-spine');
        return Math.hypot(cur.x - spine0.x, cur.y - spine0.y);
      })
      .toBeGreaterThan(20);
    await saveShot(page, 'app-overlay-layer-01-pan.png');

    const readHookSpan = async () => {
      const a = await readAnchor(page, 'hook-callout-endA-radius');
      const b = await readAnchor(page, 'hook-callout-endB-radius');
      return Math.hypot(b.x - a.x, b.y - a.y);
    };
    const span0 = await readHookSpan();
    await page.mouse.move(dragX, dragY);
    await page.mouse.wheel(0, -340);
    await expect.poll(async () => (await readHookSpan()) - span0).toBeGreaterThan(8);
    await saveShot(page, 'app-overlay-layer-02-zoom.png');

    await lockTopOrthoView(page);
    const spineBeforeTop = await readAnchor(page, 'hook-callout-spine');
    await page.mouse.move(dragX, dragY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(dragX - 85, dragY + 45, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
    await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
    await expect
      .poll(async () => {
        const cur = await readAnchor(page, 'hook-callout-spine');
        return Math.hypot(cur.x - spineBeforeTop.x, cur.y - spineBeforeTop.y);
      })
      .toBeGreaterThan(20);
    await saveShot(page, 'app-overlay-layer-03-top-ortho.png');

    await page.getByTestId('param-addon-close').click();

    // 2. Sketch/Extrude region overlay tracks pan, zoom, and Top-locked Ortho
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
    await page.getByTestId('bottom-ctx-action-0').click();
    await page.getByTestId('rail-tool-sketch.rect').click();
    await page.mouse.click(
      canvasBox.x + canvasBox.width * 0.42,
      canvasBox.y + canvasBox.height * 0.42,
    );
    await page.mouse.click(
      canvasBox.x + canvasBox.width * 0.56,
      canvasBox.y + canvasBox.height * 0.58,
    );
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-regions-overlay')).toBeVisible();

    const ext0 = await readFirstPathOrigin(page, 'extrude-regions-overlay');
    await page.keyboard.down('Shift');
    await page.mouse.move(dragX, dragY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(dragX + 75, dragY + 35, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await expect
      .poll(async () => {
        const cur = await readFirstPathOrigin(page, 'extrude-regions-overlay');
        return Math.hypot(cur.x - ext0.x, cur.y - ext0.y);
      })
      .toBeGreaterThan(15);

    const extBeforeZoom = await readFirstPathOrigin(page, 'extrude-regions-overlay');
    await page.mouse.move(dragX, dragY);
    await page.mouse.wheel(0, -320);
    await expect
      .poll(async () => {
        const cur = await readFirstPathOrigin(page, 'extrude-regions-overlay');
        return Math.hypot(cur.x - extBeforeZoom.x, cur.y - extBeforeZoom.y);
      })
      .toBeGreaterThan(8);

    await lockTopOrthoView(page);
    const extBeforeTop = await readFirstPathOrigin(page, 'extrude-regions-overlay');
    await page.mouse.move(dragX, dragY);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(dragX - 75, dragY + 40, { steps: 6 });
    await page.mouse.up({ button: 'middle' });
    await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
    await expect
      .poll(async () => {
        const cur = await readFirstPathOrigin(page, 'extrude-regions-overlay');
        return Math.hypot(cur.x - extBeforeTop.x, cur.y - extBeforeTop.y);
      })
      .toBeGreaterThan(15);
    await saveShot(page, 'app-overlay-layer-04-extrude-overlay-sync.png');

    expect(errors).toEqual([]);
  });

  test('inner-screen: hosts hook callouts inside viewport-overlay-layer right of crease and tracks zoom', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, hooksEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-hook').click();
    await page.getByTestId('param-addon-configure').click();

    const layer = page.getByTestId('viewport-overlay-layer');
    await expect(layer.getByTestId('hook-ghost-callout-overlay')).toBeVisible();

    const spine0 = await readAnchor(page, 'hook-callout-spine');
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    if (!canvasBox) throw new Error('Missing world-view-canvas bounding box');
    await page.mouse.move(
      canvasBox.x + canvasBox.width * 0.78,
      canvasBox.y + canvasBox.height * 0.5,
    );
    await page.mouse.wheel(0, -280);
    await expect
      .poll(async () => {
        const cur = await readAnchor(page, 'hook-callout-spine');
        return Math.hypot(cur.x - spine0.x, cur.y - spine0.y);
      })
      .toBeGreaterThan(2);

    const badgeBoxes = await page
      .locator('[data-testid^="hook-callout-"]')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
    expect(badgeBoxes.length).toBeGreaterThan(0);
    for (const left of badgeBoxes) {
      expect(left).toBeGreaterThanOrEqual(376);
    }
    await saveShot(page, 'app-overlay-layer-05-inner.png');
    expect(errors).toEqual([]);
  });
});
