import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

function encodeStl(tris: readonly number[][][]): Uint8Array {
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

/** Builds a hollow open-bore collar STL (`OD 30 / ID 16 / H 20`). */
function makeHollowCollarStl(ox = 0, outerR = 15, innerR = 8, height = 20, segs = 28): Uint8Array {
  const tris: number[][][] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([a, b, c], [a, c, d]);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = ox + Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = ox + Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = ox + Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = ox + Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    pushQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    pushQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
    pushQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    pushQuad([ix0, iy0, 0], [ix1, iy1, 0], [ox1, oy1, 0], [ox0, oy0, 0]);
  }
  return encodeStl(tris);
}

/** Builds an open-rim cylinder sleeve STL for F1.6 boundary corner anchor pinning & smoothing. */
function makeOpenRimCollarStl(outerR = 15, height = 20, segs = 24): Uint8Array {
  const tris: number[][][] = [];
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const x0 = Math.cos(a0) * outerR;
    const y0 = Math.sin(a0) * outerR;
    const x1 = Math.cos(a1) * outerR;
    const y1 = Math.sin(a1) * outerR;
    const zTop0 = height + (i % 4 === 0 ? 3 : 0);
    const zTop1 = height + ((i + 1) % 4 === 0 ? 3 : 0);
    tris.push(
      [
        [x0, y0, 0],
        [x1, y1, 0],
        [x1, y1, zTop1],
      ],
      [
        [x0, y0, 0],
        [x1, y1, zTop1],
        [x0, y0, zTop0],
      ],
    );
  }
  return encodeStl(tris);
}

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.SCAN_RE_SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

test.describe('Scan Mode Phase 6 — Core Mesh Operations (F1.6–F1.8)', () => {
  test('verifies de-feature & boundary anchors with R22 sync, concat vs remesh merge, auto segmentation & R23 bore views', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Full desktop journey.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const harness = createHarnessClient(page);
    await gotoApp(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await expect(page.getByTestId('scan-import-panel')).toBeVisible();

    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'collar-main.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(0)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    // Open Import -> Import second open-rim sleeve scan for F1.6 anchor pins & F1.7 Merge test
    await page.getByTestId('rail-scan-import').click();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'collar-offset.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeOpenRimCollarStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    // F1.6 De-feature tab + boundary anchor pinning + R22.1 camera sync
    await page.getByTestId('rail-scan-mesh-ops').click();
    await expect(page.getByTestId('scan-meshops-panel')).toBeVisible();
    await page.getByTestId('scan-mo-pin-corners').click();
    await expect(page.getByTestId('scan-mo-anchor-count')).toContainText(/[1-4]/);
    const pin = page
      .getByTestId('scan-meshops-overlay')
      .locator('[data-testid^="scan-mo-anchor-"]')
      .first();
    await expect(pin).toBeVisible();
    const x0 = Number(await pin.getAttribute('data-screen-x'));
    const y0 = Number(await pin.getAttribute('data-screen-y'));
    expect(x0).toBeGreaterThan(0);
    expect(y0).toBeGreaterThan(0);
    const cam0 = (await harness.readHarnessState()).camera;
    await harness.setCamera({
      ...cam0,
      target: { x: cam0.target.x + 12, y: cam0.target.y + 6, z: cam0.target.z },
    });
    await page.waitForTimeout(150);
    const x1 = Number(await pin.getAttribute('data-screen-x'));
    const y1 = Number(await pin.getAttribute('data-screen-y'));
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(4);
    await harness.setCamera({ ...cam0, target: { x: 8, y: 0, z: 0 }, zoom: cam0.zoom * 1.4 });
    await page.waitForTimeout(150);
    const xZoom = Number(await pin.getAttribute('data-screen-x'));
    expect(Number.isFinite(xZoom) && xZoom > 0 && xZoom !== x0).toBe(true);
    await harness.setCamera({
      ...cam0,
      projection: 'orthographic',
      position: { x: 8, y: 0, z: 180 },
      target: { x: 8, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 2,
    });
    await page.waitForTimeout(150);
    const xTop = Number(await pin.getAttribute('data-screen-x'));
    expect(Number.isFinite(xTop) && xTop > 0 && xTop !== xZoom).toBe(true);
    await harness.setCamera(cam0);
    await page.waitForTimeout(150);
    await saveShot(page, 'app-scan-p6-defeature-desktop.png');

    await page.getByTestId('scan-mo-smooth-boundary').click();
    await expect(page.getByTestId('scan-mo-status')).toContainText('Smoothed', { timeout: 20_000 });

    // F1.7 Merge tab (Concat vs Remesh + thin-feature warning + Create Merged preserving originals)
    await page.getByTestId('scan-mo-tab-merge').click();
    await expect(page.getByTestId('scan-mo-thin-warn')).toContainText('thin features');
    await page.getByTestId('scan-mo-mode-concat').click();
    await expect(page.getByTestId('scan-mo-concat-note')).toBeVisible();
    await page.getByTestId('scan-mo-merge-apply').click();
    await expect(page.getByTestId('scan-mo-status')).toContainText('Created', { timeout: 20_000 });
    await page.getByTestId('scan-mo-mode-remesh').click();
    await page.getByTestId('scan-mo-preset-coarse').click();
    await saveShot(page, 'app-scan-p6-merge-desktop.png');
    await page.getByTestId('scan-mo-merge-preview').click();
    await expect(page.getByTestId('scan-mo-merge-preview-note')).toContainText('Remesh ready', {
      timeout: 30_000,
    });

    // F1.8 Segment tab on the hollow collar scan
    await page.getByTestId('rail-scan-layers').click();
    await page.locator('[data-testid^="scan-layer-select-"]').first().click();
    await page.getByTestId('rail-scan-mesh-ops').click();
    await page.getByTestId('scan-mo-tab-segment').click();
    await page.getByTestId('scan-mo-seg-run').click();
    await expect(page.getByTestId('scan-mo-region-1')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('scan-mo-region-2').click();
    await saveShot(page, 'app-scan-p6-segment-desktop.png');
    await page.getByTestId('scan-mo-seg-merge').click();
    await expect(page.getByTestId('scan-mo-status')).toContainText('Merged');
    await page.getByTestId('scan-mo-seg-select').click();
    await expect(page.getByTestId('scan-mo-status')).toContainText('Selected');

    // R23 top-down and underside open-bore views on the hollow collar
    await page.getByTestId('scan-mo-seg-clear').click();
    const camReset = (await harness.readHarnessState()).camera;
    await page.getByTestId('rail-scan-layers').click();
    await harness.setCamera({
      ...camReset,
      projection: 'perspective',
      position: { x: 10, y: -10, z: 65 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p6-open-bore-top.png');
    await harness.setCamera({
      ...camReset,
      projection: 'perspective',
      position: { x: 10, y: -10, z: -45 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p6-open-bore-bottom.png');
    expect(errors).toEqual([]);
  });

  test('keeps Mesh Ops panel crease-safe (<376px) with >=44px targets on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'collar-inner.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(0)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });
    await page.getByTestId('rail-scan-mesh-ops').click();
    const panel = page.getByTestId('scan-meshops-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(376);
    const tabBox = await page.getByTestId('scan-mo-tab-defeature').boundingBox();
    expect(tabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-p6-inner-screen.png');
  });
});
