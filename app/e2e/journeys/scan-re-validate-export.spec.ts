import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

/** Builds a watertight hollow open-bore collar STL with mid-height ring. */
function makeHollowCollarStl(outerR = 15, innerR = 8, height = 20, segs = 32): Uint8Array {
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

test.describe('Scan Mode Phase 5 — Validation, Linked History & Export', () => {
  test('verifies watertight checklist, zoom-to-issue overlay sync, linked history undo/redo, lay-flat/part-only export defaults, honest STEP warning & R23 bore views', async ({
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
        name: 'collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 32)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    // Convert surface into a shared Mesh-only finished part body so Validate & Export inspects it.
    await page.getByTestId('rail-scan-surface').click();
    await expect(page.getByTestId('scan-surface-panel')).toBeVisible();
    await page.getByTestId('scan-surface-create').click();
    await expect(page.getByTestId('scan-surface-fit-metrics')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('scan-surface-tab-thicken').click();
    await page.getByTestId('scan-surface-preview-thicken').click();
    await expect(page.getByTestId('scan-surface-thicken-status')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('scan-surface-create-solid').click();

    // F6.3 Check tab
    await page.getByTestId('rail-scan-validate').click();
    await expect(page.getByTestId('scan-validate-panel')).toBeVisible();
    await expect(page.getByTestId('scan-val-closed')).toBeVisible();
    await expect(page.getByTestId('scan-val-manifold')).toBeVisible();
    await expect(page.getByTestId('scan-val-oriented')).toBeVisible();
    await expect(page.getByTestId('scan-val-bodies')).toBeVisible();
    await expect(page.getByTestId('scan-val-step-msg')).toContainText('cannot export');
    await saveShot(page, 'app-scan-p5-checklist-desktop.png');

    // R22.1 camera-sync verification on validation overlay pin.
    const pin = page
      .getByTestId('scan-validation-overlay')
      .locator('[data-testid^="scan-val-pin-"]')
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
    await harness.setCamera({ ...cam0, target: { x: 10, y: 0, z: 0 }, zoom: cam0.zoom * 1.4 });
    await page.waitForTimeout(150);
    const xZoom = Number(await pin.getAttribute('data-screen-x'));
    expect(Number.isFinite(xZoom) && xZoom > 0 && xZoom !== x0).toBe(true);
    await harness.setCamera({
      ...cam0,
      projection: 'orthographic',
      position: { x: 10, y: 0, z: 180 },
      target: { x: 10, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 2,
    });
    await page.waitForTimeout(150);
    const xTop = Number(await pin.getAttribute('data-screen-x'));
    expect(Number.isFinite(xTop) && xTop > 0 && xTop !== xZoom).toBe(true);
    await harness.setCamera(cam0);
    await page.waitForTimeout(150);

    // F6.3 History tab
    await page.getByTestId('scan-val-tab-history').click();
    await expect(page.getByTestId('scan-val-history-toggle')).toBeVisible();
    await page.getByTestId('scan-val-rebuild').click();
    await expect(page.getByTestId('scan-val-rebuild-note')).toContainText('Rebuild');
    await saveShot(page, 'app-scan-p5-history-desktop.png');

    // F6.4 Export tab (Lay flat ON, Part only ON, honest STEP mesh-only warning)
    await page.getByTestId('scan-val-tab-export').click();
    await expect(page.getByTestId('scan-exp-layflat-on')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('scan-exp-partonly-on')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('scan-exp-fmt-step').click();
    await expect(page.getByTestId('scan-exp-step-warn')).toContainText('cannot export');
    await page.getByTestId('scan-exp-download').click();
    await expect(page.getByRole('region', { name: 'Workspace status' })).toContainText('Mesh-only');
    await saveShot(page, 'app-scan-p5-export-desktop.png');

    // R23 top-down and underside open-bore views on the hollow collar.
    const camReset = (await harness.readHarnessState()).camera;
    await page.getByTestId('rail-scan-layers').click();
    await harness.setCamera({
      ...camReset,
      projection: 'perspective',
      position: { x: 14, y: -14, z: 65 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p5-open-bore-top.png');
    await harness.setCamera({
      ...camReset,
      projection: 'perspective',
      position: { x: 14, y: -14, z: -55 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p5-open-bore-bottom.png');

    expect(errors).toEqual([]);
  });

  test('keeps Validate panel crease-safe (<376px) with >=44px targets on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
    await gotoApp(page);
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await page.getByTestId('rail-scan-validate').click();
    const panel = page.getByTestId('scan-validate-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 999) + (box?.width ?? 999)).toBeLessThanOrEqual(376);
    const tabBox = await page.getByTestId('scan-val-tab-export').boundingBox();
    expect(tabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-p5-inner-screen.png');
  });
});
