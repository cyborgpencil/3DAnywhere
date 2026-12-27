import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

function encodeBinaryStl(tris: readonly number[][][]): Uint8Array {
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

/** Builds a closed-wall hollow open-bore collar STL (both ends OPEN for R23 verification). */
function makeHollowCollarStl(
  outerR = 15,
  innerR = 8,
  height = 20,
  segs = 32,
  offset: readonly [number, number, number] = [0, 0, 0],
): Uint8Array {
  const tris: number[][][] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([a, b, c], [a, c, d]);
  };
  const [dx, dy, dz] = offset;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR + dx;
    const oy0 = Math.sin(a0) * outerR + dy;
    const ox1 = Math.cos(a1) * outerR + dx;
    const oy1 = Math.sin(a1) * outerR + dy;
    const ix0 = Math.cos(a0) * innerR + dx;
    const iy0 = Math.sin(a0) * innerR + dy;
    const ix1 = Math.cos(a1) * innerR + dx;
    const iy1 = Math.sin(a1) * innerR + dy;
    const z0 = dz;
    const z1 = height + dz;
    pushQuad([ox0, oy0, z0], [ox1, oy1, z0], [ox1, oy1, z1], [ox0, oy0, z1]);
    pushQuad([ix1, iy1, z0], [ix0, iy0, z0], [ix0, iy0, z1], [ix1, iy1, z1]);
    pushQuad([ox0, oy0, z1], [ox1, oy1, z1], [ix1, iy1, z1], [ix0, iy0, z1]);
    pushQuad([ix0, iy0, z0], [ix1, iy1, z0], [ox1, oy1, z0], [ox0, oy0, z0]);
  }
  return encodeBinaryStl(tris);
}

function makeConeFrustumStl(r0 = 6, r1 = 14, height = 18, segs = 28): Uint8Array {
  const tris: number[][][] = [];
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const b0 = [Math.cos(a0) * r0, Math.sin(a0) * r0, 0];
    const b1 = [Math.cos(a1) * r0, Math.sin(a1) * r0, 0];
    const t0 = [Math.cos(a0) * r1, Math.sin(a0) * r1, height];
    const t1 = [Math.cos(a1) * r1, Math.sin(a1) * r1, height];
    tris.push([b0, b1, t1], [b0, t1, t0]);
  }
  return encodeBinaryStl(tris);
}

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.SCAN_RE_SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

test.describe('Scan Mode Phase 6 (P1) — Symmetry, Global Align, Multi-Section & Extended Constrained Primitives', () => {
  test('verifies F2.3 symmetry, F2.4 global 3+ align, F3.6 multi/silhouette sections, F3.7 cone + constraints, and R23 open-bore views', async ({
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
        name: 'collar-a.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 32, [0, 0, 0])),
      },
      {
        name: 'collar-b.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 32, [1.5, -0.5, 0.2])),
      },
      {
        name: 'collar-c.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 32, [-1.0, 1.0, -0.2])),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '3', {
      timeout: 30_000,
    });

    // F2.3: Symmetry Plane with mirrored overlay + Create Datum Plane
    await page.getByTestId('rail-scan-align').click();
    await expect(page.getByTestId('scan-align-panel')).toBeVisible();
    await page.getByTestId('scan-align-tab-symmetry').click();
    await page.getByTestId('scan-sym-seed-btn').click();
    await expect(page.getByTestId('scan-sym-readout')).toBeVisible();
    await expect(page.getByTestId('scan-symmetry-badge')).toBeVisible();
    await page.getByTestId('scan-sym-optimize').click();
    await page.getByTestId('scan-sym-create-datum').click();
    await saveShot(page, 'app-scan-re-p6-symmetry-desktop.png');

    // F2.4: Global Multi-Scan Alignment (3+ scans)
    await page.getByTestId('rail-scan-register').click();
    await expect(page.getByTestId('scan-register-panel')).toBeVisible();
    await page.getByTestId('scan-reg-tab-global').click();
    await page.getByTestId('scan-global-run').click();
    await expect(page.getByTestId('scan-global-matrix')).toBeVisible();
    await expect(page.getByTestId('scan-global-readout')).toBeVisible();
    await saveShot(page, 'app-scan-re-p6-global-align-desktop.png');
    await page.getByTestId('scan-global-apply').click();

    // F3.6: Multi-Section (Parallel + Silhouette preserving inner open bore)
    await page.getByTestId('rail-scan-slice').click();
    await expect(page.getByTestId('scan-slice-panel')).toBeVisible();
    await page.getByTestId('scan-slice-mode-parallel').click();
    await expect(page.getByTestId('scan-multi-section-readout')).toContainText('4 planes');
    await saveShot(page, 'app-scan-re-p6-multisection-desktop.png');
    await page.getByTestId('scan-slice-send').click();

    await page.getByTestId('scan-slice-mode-silhouette').click();
    await expect(page.getByTestId('scan-multi-section-readout')).toContainText('hole');
    await page.getByTestId('scan-slice-send').click();

    // F3.7: Extended primitives (Cylinder + Cone) + Design-Intent Constraints
    await page.getByTestId('rail-scan-import').click();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'cone-ref.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeConeFrustumStl(6, 14, 18, 28)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '4', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-primitives').click();
    await expect(page.getByTestId('scan-primitives-panel')).toBeVisible();
    await page.getByTestId('scan-prim-tab-cylinder').click();
    await page.getByTestId('scan-prim-fit').click();
    await expect(page.getByTestId('scan-prim-readout')).toBeVisible();
    await page.getByTestId('scan-prim-create').click();

    await page.getByTestId('scan-prim-tab-cone').click();
    await page.getByTestId('scan-prim-fit').click();
    await expect(page.getByTestId('scan-prim-readout')).toContainText('Half-angle');
    await page.getByTestId('scan-prim-create').click();

    await page.getByTestId('scan-prim-mode-constraints').click();
    await expect(page.getByTestId('scan-prim-constraints-section')).toBeVisible();
    await page.getByTestId('scan-prim-con-coaxial').click();
    await page.getByTestId('scan-prim-con-apply').click();
    await expect(page.getByTestId('scan-prim-con-readout')).toContainText('RMS');
    await saveShot(page, 'app-scan-re-p6-extprim-constraints-desktop.png');

    // R23: Rotate camera top-down into bore and underside into mouth on hollow collar
    await harness.setCamera({
      projection: 'perspective',
      position: { x: 0, y: 0, z: 95 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p6-collar-top-bore-open.png');

    await harness.setCamera({
      projection: 'perspective',
      position: { x: 0, y: 0, z: -75 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p6-collar-underside-open.png');

    // Verify native Parts carry-over
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('mode-dropdown')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('keeps Phase 6 Align & Primitives panels crease-safe with >= 44 px targets on inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch check.');
    test.setTimeout(90_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'collar-inner.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowCollarStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-primitives').click();
    const panel = page.getByTestId('scan-primitives-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(376);
    const coneBtn = await page.getByTestId('scan-prim-tab-cone').boundingBox();
    expect(coneBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-re-p6-inner-screen.png');
  });
});
