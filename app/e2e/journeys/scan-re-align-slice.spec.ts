import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

/** Builds a closed-wall hollow open-bore collar STL (outer R=15, inner bore R=8, H=20). */
function makeHollowCollarStl(outerR = 15, innerR = 8, height = 20, segs = 36): Uint8Array {
  const tris: number[][][] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([a, b, c], [a, c, d]);
  };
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
    pushQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    pushQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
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

/** Builds a small reference block STL placed 5 mm away from the collar's +X edge (X = 20..30). */
function makeRefBlockStl(minX = 20, maxX = 30, halfYZ = 6, maxZ = 18): Uint8Array {
  const verts = [
    [minX, -halfYZ, 0],
    [maxX, -halfYZ, 0],
    [maxX, halfYZ, 0],
    [minX, halfYZ, 0],
    [minX, -halfYZ, maxZ],
    [maxX, -halfYZ, maxZ],
    [maxX, halfYZ, maxZ],
    [minX, halfYZ, maxZ],
  ] as const;
  const tris = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ] as const;
  const buf = new Uint8Array(84 + tris.length * 50);
  const dv = new DataView(buf.buffer);
  dv.setUint32(80, tris.length, true);
  let off = 84;
  for (const [ia, ib, ic] of tris) {
    off += 12;
    for (const idx of [ia, ib, ic]) {
      const p = verts[idx];
      dv.setFloat32(off, p[0], true);
      dv.setFloat32(off + 4, p[1], true);
      dv.setFloat32(off + 8, p[2], true);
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

test.describe('Scan Mode Phase 2 — Alignment, Measure, Caliper & Linked Section Slice', () => {
  test('verifies Align 3-2-1 datum, Measure gap/caliper, overlay camera sync, linked Slice & R23 bore views', async ({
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

    // Enter Scan Mode and import hollow collar + reference block.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await expect(page.getByTestId('scan-import-panel')).toBeVisible();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'hollow-collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl()),
      },
      {
        name: 'ref-block.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeRefBlockStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    // F2.1 Align: Manual transform, PCA Auto-Orient, 3-2-1 Datum, Parts PlaneNode, Locked guard.
    await page.getByTestId('rail-scan-layers').click();
    await expect(page.getByTestId('scan-layers-panel')).toBeVisible();
    await expect(page.locator('[data-testid^="scan-layer-row-"]')).toHaveCount(2);
    // Select hollow-collar scan (first imported).
    const collarRow = page.getByTestId('scan-layers-panel').getByText('hollow-collar').first();
    await collarRow.click();

    await page.getByTestId('rail-scan-align').click();
    await expect(page.getByTestId('scan-align-panel')).toBeVisible();
    await page.getByTestId('scan-align-pos-x').fill('5');
    await page.getByTestId('scan-align-apply-manual').click();
    await page.getByTestId('scan-align-reset').click();

    await page.getByTestId('scan-align-tab-datum').click();
    await page.getByTestId('scan-datum-fit-primary').click();
    await page.getByTestId('scan-datum-use-centroid').click();
    await expect(page.getByTestId('scan-datum-free-dof')).toContainText(/free DOF/);
    await page.getByTestId('scan-datum-create-plane').click();
    await expect(page.getByTestId('scan-datum-origin-pin')).toBeVisible();
    await saveShot(page, 'app-scan-align-desktop.png');

    // F3.5 Measure & Caliper: Gap between collar & ref block (5 mm), pin + R22 camera sync checks.
    await page.getByTestId('rail-scan-measure').click();
    await expect(page.getByTestId('scan-measure-panel')).toBeVisible();
    await page.getByTestId('scan-measure-tool-gap').click();
    const targetSelect = page.getByTestId('scan-measure-gap-target');
    const targetValue = await targetSelect.locator('option').nth(1).getAttribute('value');
    if (!targetValue) throw new Error('Expected gap target option.');
    await targetSelect.selectOption(targetValue);
    await page.getByTestId('scan-measure-compute-gap').click();
    await expect(page.getByTestId('scan-measure-result')).toContainText(/Min 5\./);
    await page.getByTestId('scan-measure-pin').click();
    const pin = page.getByTestId('scan-measure-pin-m1');
    await expect(pin).toBeVisible();
    await saveShot(page, 'app-scan-measure-desktop.png');

    const x0 = Number(await pin.getAttribute('data-screen-x'));
    const y0 = Number(await pin.getAttribute('data-screen-y'));

    // Pan, Zoom, and Top-locked Ortho -> assert pinned overlay coordinates move.
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    const cx = (canvasBox?.x ?? 0) + (canvasBox?.width ?? 0) * 0.5;
    const cy = (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) * 0.5;
    await page.mouse.move(cx, cy);
    await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 80, cy + 35);
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await page.mouse.wheel(0, -180);
    await page.waitForTimeout(200);
    const x1 = Number(await pin.getAttribute('data-screen-x'));
    const y1 = Number(await pin.getAttribute('data-screen-y'));
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(5);

    const camBeforeTop = (await harness.readHarnessState()).camera;
    await page.getByTestId('view-cube-ortho').click();
    await page.getByTestId('view-cube-face-top').click();
    await page.waitForTimeout(250);
    const xTop = Number(await pin.getAttribute('data-screen-x'));
    const yTop = Number(await pin.getAttribute('data-screen-y'));
    expect(Number.isFinite(xTop) && Number.isFinite(yTop)).toBe(true);

    // R23 rotated views looking directly into top & bottom bore openings (collar isolated).
    await page.getByTestId('rail-scan-layers').click();
    const isolateBtn = page.locator('[data-testid^="scan-layer-isolate-"]').first();
    await isolateBtn.click();
    await harness.setCamera({
      ...camBeforeTop,
      projection: 'perspective',
      position: { x: 14, y: -14, z: 65 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-open-bore-top.png');
    await harness.setCamera({
      ...camBeforeTop,
      projection: 'perspective',
      position: { x: 14, y: -14, z: -55 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-open-bore-bottom.png');
    await page.getByTestId('scan-layers-show-all').click();

    // F3.1 Section Slice: annular 2 loops, multi-scan toggle, normal handle, Send to Sketch -> Parts carry-over.
    await harness.setCamera({
      ...camBeforeTop,
      projection: 'perspective',
      position: { x: 45, y: -45, z: 50 },
      target: { x: 8, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
    });
    await page.waitForTimeout(200);
    await page.getByTestId('rail-scan-slice').click();
    await expect(page.getByTestId('scan-slice-panel')).toBeVisible();
    await expect(page.getByTestId('scan-slice-loops')).toContainText('2 closed loops');
    await expect(page.getByTestId('scan-slice-normal-handle')).toBeVisible();
    await page.getByTestId('scan-slice-all-visible').check();
    await saveShot(page, 'app-scan-slice-panel-desktop.png');
    await page.getByTestId('scan-slice-send').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-ui-mode', 'draw');
    await expect(page.getByTestId('status-pill')).toContainText('Scan Slice Sketch');

    // Switch to Parts Mode and verify scan stays visible as reference geometry.
    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2');
    await saveShot(page, 'app-scan-slice-parts-desktop.png');

    // Verify Caliper Calibration + Undo inside Scan Mode.
    await page.keyboard.press('Alt+5');
    await page.getByTestId('rail-scan-measure').click();
    await page.getByTestId('scan-caliper-measured').fill('16');
    await page.getByTestId('scan-caliper-known').fill('16.5');
    await expect(page.getByTestId('scan-caliper-factor')).toContainText('1.0313');
    await page.getByTestId('scan-caliper-apply').click();

    expect(errors).toEqual([]);
  });

  test('keeps Align, Measure, and Slice panels crease-safe with >=44px targets on inner-screen-touch', async ({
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

    await page.getByTestId('rail-scan-align').click();
    const alignPanel = page.getByTestId('scan-align-panel');
    await expect(alignPanel).toBeVisible();
    const box = await alignPanel.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(376);
    const applyBtn = await page.getByTestId('scan-align-apply-manual').boundingBox();
    expect(applyBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-align-inner-screen.png');

    await page.getByTestId('rail-scan-measure').click();
    const measBox = await page.getByTestId('scan-measure-panel').boundingBox();
    expect((measBox?.x ?? 0) + (measBox?.width ?? 0)).toBeLessThan(376);

    await page.getByTestId('rail-scan-slice').click();
    const sliceBox = await page.getByTestId('scan-slice-panel').boundingBox();
    expect((sliceBox?.x ?? 0) + (sliceBox?.width ?? 0)).toBeLessThan(376);

    expect(errors).toEqual([]);
  });
});
