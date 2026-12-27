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
function makeHollowCollarStl(outerR = 15, innerR = 8, height = 20, segs = 32): Uint8Array {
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
  return encodeBinaryStl(tris);
}

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.SCAN_RE_SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

test.describe('Scan Mode Phase 7 (P1) — Manual Quad, Auto Surface & Fill/Extend/Blend', () => {
  test('verifies F4.4 Quad, F4.5 Auto, F4.6 Fill/Extend/Blend, R23 open-bore views, and Parts carry-over', async ({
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
        name: 'collar-surf.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowCollarStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    // R23: Capture unobstructed hollow collar top-down and underside open-bore views before full-scan patch overlays
    await harness.setCamera({
      projection: 'perspective',
      position: { x: 0, y: 0, z: 95 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-collar-top-bore-open.png');

    await harness.setCamera({
      projection: 'perspective',
      position: { x: 0, y: 0, z: -75 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 1, z: 0 },
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-collar-underside-open.png');

    // F4.4: Manual Quad Freeform Surface (Seed 4-Pt, Extrude Edge, Toggle Crease, Symmetry X, Commit)
    await page.getByTestId('rail-scan-surface').click();
    await expect(page.getByTestId('scan-surface-panel')).toBeVisible();
    await page.getByTestId('scan-surface-tab-quad').click();
    await page.getByTestId('scan-quad-seed').click();
    await expect(page.getByTestId('scan-quad-readout')).toBeVisible();
    await expect(page.getByTestId('scan-quad-vtx-0')).toBeVisible();
    await page.getByTestId('scan-quad-extrude').click();
    await page.getByTestId('scan-quad-crease').click();
    await expect(page.getByTestId('scan-quad-readout')).toContainText('2q · 1 cr');
    await page.getByTestId('scan-quad-sym-X').click();
    await saveShot(page, 'app-scan-re-p7-quad-desktop.png');
    await page.getByTestId('scan-quad-commit').click();

    // F4.5: Basic Automatic Surfacing (Medium preview, Accept, Edit in Quad)
    await page.getByTestId('scan-surface-tab-auto').click();
    await page.getByTestId('scan-auto-density-medium').click();
    await page.getByTestId('scan-auto-preview').click();
    await expect(page.getByTestId('scan-auto-readout')).toContainText('81q');
    await saveShot(page, 'app-scan-re-p7-auto-desktop.png');
    await page.getByTestId('scan-auto-accept').click();
    await page.getByTestId('scan-auto-edit-quad').click();
    await expect(page.getByTestId('scan-quad-surface-tab')).toBeVisible();

    // F4.6: Fill, Extend & Blend (Extend G2, Blend G2, Fill G1)
    await page.getByTestId('scan-surface-tab-ops').click();
    await page.getByTestId('scan-surfops-mode-extend').click();
    await page.getByTestId('scan-surfops-cont-G2').click();
    await page.getByTestId('scan-surfops-apply').click();
    await expect(page.getByTestId('scan-surfops-status')).toContainText('Extended G2');

    await page.getByTestId('scan-surfops-mode-blend').click();
    await page.getByTestId('scan-surfops-apply').click();
    await expect(page.getByTestId('scan-surfops-status')).toContainText('Blend G2');
    await saveShot(page, 'app-scan-re-p7-ops-blend-desktop.png');

    await page.getByTestId('scan-surfops-mode-fill').click();
    await page.getByTestId('scan-surfops-cont-G1').click();
    await page.getByTestId('scan-surfops-apply').click();
    await expect(page.getByTestId('scan-surfops-status')).toContainText('Filled G1');

    // Open in Parts carry-over check
    await page.getByTestId('scan-surface-open-parts').click();
    await expect(page.getByTestId('mode-dropdown')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('keeps Phase 7 Surface panel crease-safe with >= 44 px targets on inner screen', async ({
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

    await page.getByTestId('rail-scan-surface').click();
    const panel = page.getByTestId('scan-surface-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(376);
    await page.getByTestId('scan-surface-tab-quad').click();
    const seedBtn = await page.getByTestId('scan-quad-seed').boundingBox();
    expect(seedBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-re-p7-inner-screen.png');
  });
});
