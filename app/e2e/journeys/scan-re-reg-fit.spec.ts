import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

/** Builds a closed-wall hollow open-bore collar STL with optional rigid translation. */
function makeHollowCollarStl(
  outerR = 15,
  innerR = 8,
  height = 20,
  segs = 36,
  offset: readonly [number, number, number] = [0, 0, 0],
): Uint8Array {
  const tris: number[][][] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([a, b, c], [a, c, d]);
  };
  const [oxOff, oyOff, ozOff] = offset;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR + oxOff;
    const oy0 = Math.sin(a0) * outerR + oyOff;
    const ox1 = Math.cos(a1) * outerR + oxOff;
    const oy1 = Math.sin(a1) * outerR + oyOff;
    const ix0 = Math.cos(a0) * innerR + oxOff;
    const iy0 = Math.sin(a0) * innerR + oyOff;
    const ix1 = Math.cos(a1) * innerR + oxOff;
    const iy1 = Math.sin(a1) * innerR + oyOff;
    const z0 = ozOff;
    const z1 = height + ozOff;
    pushQuad([ox0, oy0, z0], [ox1, oy1, z0], [ox1, oy1, z1], [ox0, oy0, z1]);
    pushQuad([ix1, iy1, z0], [ix0, iy0, z0], [ix0, iy0, z1], [ix1, iy1, z1]);
    pushQuad([ox0, oy0, z1], [ox1, oy1, z1], [ix1, iy1, z1], [ix0, iy0, z1]);
    pushQuad([ix0, iy0, z0], [ix1, iy1, z0], [ox1, oy1, z0], [ox0, oy0, z0]);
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

test.describe('Scan Mode Phase 3 — Registration, Primitives, Fitted Sketches & Clearance Offsets', () => {
  test('verifies Kabsch/ICP registration, overlay sync, R23 open-bore views, Primitives, and Fit Sketch + Offset', async ({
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
        name: 'fixed-collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 36, [0, 0, 0])),
      },
      {
        name: 'moving-collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 36, [18, 4, 2])),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    // F2.2 Register: Kabsch 3+ pairs + ICP refinement + R22 camera sync assertions.
    await page.getByTestId('rail-scan-register').click();
    await expect(page.getByTestId('scan-register-panel')).toBeVisible();
    await page.getByTestId('scan-reg-auto-pairs').click();
    await expect(page.getByTestId('scan-reg-pair-count')).toContainText('Pairs: 3 / 3+');

    const regM1 = page.getByTestId('scan-reg-pin-m1');
    const regF1 = page.getByTestId('scan-reg-pin-f1');
    await expect(regM1).toBeVisible();
    await expect(regF1).toBeVisible();
    const x0 = Number(await regM1.getAttribute('data-screen-x'));
    const y0 = Number(await regM1.getAttribute('data-screen-y'));

    const cam0 = (await harness.readHarnessState()).camera;
    await harness.setCamera({
      ...cam0,
      target: { x: cam0.target.x + 15, y: cam0.target.y + 8, z: cam0.target.z },
    });
    await page.waitForTimeout(150);
    const x1 = Number(await regM1.getAttribute('data-screen-x'));
    const y1 = Number(await regM1.getAttribute('data-screen-y'));
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(5);

    await harness.setCamera({ ...cam0, zoom: cam0.zoom * 1.4 });
    await page.waitForTimeout(150);
    const xZoom = Number(await regM1.getAttribute('data-screen-x'));
    expect(Number.isFinite(xZoom)).toBe(true);

    await harness.setCamera({
      ...cam0,
      projection: 'orthographic',
      position: { x: 0, y: 0, z: 180 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 2,
    });
    await page.waitForTimeout(150);
    const xTop = Number(await regM1.getAttribute('data-screen-x'));
    expect(Number.isFinite(xTop)).toBe(true);
    await harness.setCamera(cam0);
    await page.waitForTimeout(150);

    await page.getByTestId('scan-reg-kabsch').click();
    await page.getByTestId('scan-reg-icp').click();
    await expect(page.getByTestId('scan-reg-readout')).toContainText('ICP RMS');
    await expect(page.getByTestId('scan-reg-readout')).toContainText('Overlap');
    await saveShot(page, 'app-scan-p3-register-desktop.png');
    await page.getByTestId('scan-reg-apply').click();

    // R23 rotated views looking directly into top & bottom bore openings (fixed collar isolated).
    await page.getByTestId('rail-scan-layers').click();
    await expect(page.getByTestId('scan-layers-panel')).toBeVisible();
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
    await saveShot(page, 'app-scan-p3-open-bore-top.png');
    await harness.setCamera({
      ...cam0,
      projection: 'perspective',
      position: { x: 14, y: -14, z: -55 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-p3-open-bore-bottom.png');
    await page.getByTestId('scan-layers-show-all').click();
    await harness.setCamera(cam0);
    await page.waitForTimeout(200);

    // F3.4 Primitives: Fit Cylinder -> AxisNode + PointNode; Fit Plane -> PlaneNode.
    await page.getByTestId('rail-scan-primitives').click();
    await expect(page.getByTestId('scan-primitives-panel')).toBeVisible();
    await page.getByTestId('scan-prim-tab-cylinder').click();
    await page.getByTestId('scan-prim-fit').click();
    await expect(page.getByTestId('scan-prim-readout')).toContainText('Radius');
    await expect(page.getByTestId('scan-prim-readout')).toContainText('Inliers');
    await expect(page.getByTestId('scan-prim-center-pin')).toBeVisible();
    await saveShot(page, 'app-scan-p3-primitives-desktop.png');
    await page.getByTestId('scan-prim-create').click();
    await page.getByTestId('scan-prim-tab-plane').click();
    await page.getByTestId('scan-prim-fit').click();
    await page.getByTestId('scan-prim-create').click();

    // F3.2 + F3.3 Fit Sketch & Clearance Offset -> Send to Sketch -> Parts Mode carry-over.
    await page.getByTestId('rail-scan-sketchfit').click();
    await expect(page.getByTestId('scan-sketchfit-panel')).toBeVisible();
    await expect(page.getByTestId('scan-fit-summary')).toContainText(/circles|lines/);
    await page.getByTestId('scan-fit-preset-normal').click();
    await expect(page.getByTestId('scan-fit-offset-readout')).toContainText('offset');
    await saveShot(page, 'app-scan-p3-sketchfit-desktop.png');
    await page.getByTestId('scan-fit-send').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-ui-mode', 'draw');

    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2');
    await saveShot(page, 'app-scan-p3-parts-desktop.png');

    expect(errors).toEqual([]);
  });

  test('keeps Register, Primitives, and Fit Sketch panels crease-safe with >=44px targets on inner-screen-touch', async ({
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
    await page.getByTestId('scan-import-sample').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-register').click();
    const regBox = await page.getByTestId('scan-register-panel').boundingBox();
    expect((regBox?.x ?? 0) + (regBox?.width ?? 0)).toBeLessThan(376);
    const kabschBtn = await page.getByTestId('scan-reg-kabsch').boundingBox();
    expect(kabschBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-p3-inner-screen.png');

    await page.getByTestId('rail-scan-primitives').click();
    const primBox = await page.getByTestId('scan-primitives-panel').boundingBox();
    expect((primBox?.x ?? 0) + (primBox?.width ?? 0)).toBeLessThan(376);

    await page.getByTestId('rail-scan-sketchfit').click();
    const fitBox = await page.getByTestId('scan-sketchfit-panel').boundingBox();
    expect((fitBox?.x ?? 0) + (fitBox?.width ?? 0)).toBeLessThan(376);

    expect(errors).toEqual([]);
  });
});
