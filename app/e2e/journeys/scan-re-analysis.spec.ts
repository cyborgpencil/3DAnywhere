import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

/** Builds a watertight hollow open-bore collar STL with a mid-height ring for pure radial normals. */
function makeHollowCollarStl(outerR = 15, innerR = 8, height = 20, segs = 36): Uint8Array {
  const tris: number[][][] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([a, b, c], [a, c, d]);
  };
  const zm = height * 0.5;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    pushQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, zm], [ox0, oy0, zm]);
    pushQuad([ox0, oy0, zm], [ox1, oy1, zm], [ox1, oy1, height], [ox0, oy0, height]);
    pushQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, zm], [ix1, iy1, zm]);
    pushQuad([ix1, iy1, zm], [ix0, iy0, zm], [ix0, iy0, height], [ix1, iy1, height]);
    pushQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    pushQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  const buf = new Uint8Array(84 + tris.length * 50);
  const dv = new DataView(buf.buffer);
  dv.setUint32(80, tris.length, true);
  let off = 84;
  for (const tri of tris) {
    off += 12;
    for (const p of tri) {
      dv.setFloat32(off, p[0] ?? 0, true);
      dv.setFloat32(off + 4, p[1] ?? 0, true);
      dv.setFloat32(off + 8, p[2] ?? 0, true);
      off += 12;
    }
    off += 2;
  }
  return buf;
}

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.SCAN_RE_SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

test.describe('Scan Mode Phase 4 — Deviation, Clearance, Interference & Wall Thickness', () => {
  test('verifies signed deviation heatmap, clearance/interference, wall thickness section cut, overlay sync & R23 bore views', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Full desktop journey.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await expect(page.getByTestId('scan-import-panel')).toBeVisible();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'ref-collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 36)),
      },
      {
        name: 'design-collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(15.3, 7.8, 20, 36)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    // F6.1 Signed Deviation Heatmap
    await page.getByTestId('rail-scan-analyze').click();
    await expect(page.getByTestId('scan-analysis-panel')).toBeVisible();
    await expect(page.getByTestId('scan-analysis-sign')).toContainText('+ Outside / - Inside');
    await expect(page.getByTestId('scan-analysis-legend')).toBeVisible();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('RMS');
    await page.getByTestId('scan-analysis-pin-worst').click();
    const worstPin = page
      .getByTestId('scan-analysis-overlay')
      .locator('[data-testid^="scan-analysis-pin-"]')
      .first();
    await expect(worstPin).toBeVisible();

    // R22.1 camera-sync verification across pan, zoom, and Top-locked Ortho
    const x0 = Number(await worstPin.getAttribute('data-screen-x'));
    const y0 = Number(await worstPin.getAttribute('data-screen-y'));
    expect(x0).toBeGreaterThan(0);
    expect(y0).toBeGreaterThan(0);
    const cam0 = (await harness.readHarnessState()).camera;
    await harness.setCamera({
      ...cam0,
      target: { x: cam0.target.x + 12, y: cam0.target.y + 6, z: cam0.target.z },
    });
    await page.waitForTimeout(150);
    const x1 = Number(await worstPin.getAttribute('data-screen-x'));
    const y1 = Number(await worstPin.getAttribute('data-screen-y'));
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(4);

    await harness.setCamera({ ...cam0, zoom: cam0.zoom * 1.4 });
    await page.waitForTimeout(150);
    const xZoom = Number(await worstPin.getAttribute('data-screen-x'));
    expect(Number.isFinite(xZoom) && xZoom > 0).toBe(true);

    await harness.setCamera({
      ...cam0,
      projection: 'orthographic',
      position: { x: 0, y: 0, z: 180 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 2,
    });
    await page.waitForTimeout(150);
    const xTop = Number(await worstPin.getAttribute('data-screen-x'));
    expect(Number.isFinite(xTop) && xTop > 0).toBe(true);
    await harness.setCamera(cam0);
    await page.waitForTimeout(150);
    await saveShot(page, 'app-scan-p4-deviation-desktop.png');

    // F6.2 Clearance & Interference
    await page.getByTestId('scan-analysis-tab-clearance').click();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Hit');
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Vol ~');
    await page.getByTestId('scan-analysis-pin-worst').click();
    await saveShot(page, 'app-scan-p4-clearance-desktop.png');

    await page.getByTestId('scan-analysis-tab-interference').click();
    await expect(page.getByTestId('scan-analysis-legend')).toContainText('Hit');

    // F6.2 Wall Thickness + Section Cut
    await page.getByTestId('scan-analysis-tab-thickness').click();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Mean');
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Thin');
    await page.getByTestId('scan-analysis-cut-on').click();
    const cutHandle = page.getByTestId('scan-analysis-cut-handle');
    await expect(cutHandle).toBeVisible();
    const ch0 = Number(await cutHandle.getAttribute('data-screen-x'));
    await harness.setCamera({ ...cam0, target: { x: cam0.target.x + 10, y: cam0.target.y, z: 0 } });
    await page.waitForTimeout(150);
    expect(Number(await cutHandle.getAttribute('data-screen-x'))).not.toBe(ch0);
    await harness.setCamera(cam0);
    await page.waitForTimeout(150);
    await saveShot(page, 'app-scan-p4-thickness-section-desktop.png');

    // R23 rotate-for-inside top-down and underside open-bore views
    await page.getByTestId('scan-analysis-cut-off').click();
    await page.getByTestId('scan-analysis-clear').click();
    await page.getByTestId('rail-scan-layers').click();
    await expect(page.locator('[data-testid^="scan-layer-row-"]')).toHaveCount(2);
    await page.locator('[data-testid^="scan-layer-isolate-"]').first().click();
    await harness.setCamera({
      ...cam0,
      projection: 'perspective',
      position: { x: 14, y: -14, z: 65 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p4-open-bore-top.png');
    await harness.setCamera({
      ...cam0,
      projection: 'perspective',
      position: { x: 14, y: -14, z: -55 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p4-open-bore-bottom.png');
    await page.getByTestId('scan-layers-show-all').click();
    await harness.setCamera(cam0);

    // Parts Mode shared reference carry-over
    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2');
    await saveShot(page, 'app-scan-p4-parts-desktop.png');

    expect(errors).toEqual([]);
  });

  test('keeps Analyze panel crease-safe (<376px) with >=44px targets on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 24)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-analyze').click();
    const panel = page.getByTestId('scan-analysis-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(376);
    const tabBtn = await page.getByTestId('scan-analysis-tab-deviation').boundingBox();
    expect(tabBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-p4-inner-screen.png');

    expect(errors).toEqual([]);
  });
});
