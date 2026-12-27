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

/** Closed-wall hollow open-bore collar STL (both ends OPEN for R23 verification). */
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

test.describe('Scan Mode Phase 7 (P1) — Parts+ Carry-Over, Relief & Quality/Mfg Analysis', () => {
  test('exercises F5.3 relief, F5.7 pipe, F5.8 shell/split, F5.9 mirror/pattern, F6.6 analysis & R23 bore views', async ({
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
        name: 'collar-fixture.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 32)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    // F6.6 Quality & Manufacturability Analysis (first on clean unoccluded scan)
    await page.getByTestId('rail-scan-analyze').click();
    await expect(page.getByTestId('scan-analysis-panel')).toBeVisible();
    await harness.setCamera({
      position: { x: 42, y: -48, z: 42 },
      target: { x: 0, y: 0, z: 12 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 1,
    });
    await page.getByTestId('scan-analysis-tab-zebra').click();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Creases');
    await expect(page.getByTestId('scan-analysis-error')).toHaveCount(0);
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-zebra.png');

    await page.getByTestId('scan-analysis-tab-curvature').click();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Mean H');

    await page.getByTestId('scan-analysis-tab-draft').click();
    await expect(page.getByTestId('scan-analysis-dir-badge')).toBeVisible();
    const dirBefore = await page
      .getByTestId('scan-analysis-dir-badge')
      .getAttribute('data-screen-x');
    await harness.setCamera({
      position: { x: 40, y: -70, z: 55 },
      target: { x: 18, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'orthographic',
      zoom: 1.8,
    });
    await page.waitForTimeout(200);
    const dirAfter = await page
      .getByTestId('scan-analysis-dir-badge')
      .getAttribute('data-screen-x');
    expect(dirAfter).not.toBe(dirBefore);
    await saveShot(page, 'app-scan-re-p7-draft-overhang.png');

    await page.getByTestId('scan-analysis-tab-undercut').click();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Undercut');
    await page.getByTestId('scan-analysis-tab-overhang').click();
    await expect(page.getByTestId('scan-analysis-stats')).toContainText('Overhang');

    // F5.3 Variable Offset & Relief
    await page.getByTestId('rail-scan-solids').click();
    await expect(page.getByTestId('scan-solids-panel')).toBeVisible();
    await page.getByTestId('scan-solids-tab-relief').click();
    await page.getByTestId('scan-relief-add-zone').click();
    await expect(page.getByTestId('scan-relief-legend')).toBeVisible();
    await expect(page.getByTestId('scan-relief-pin-rel-1')).toBeVisible();
    await page.getByTestId('scan-solids-apply').click();
    await expect(page.getByTestId('scan-solids-status')).toContainText('Relief Solid');

    // F5.7 Hollow Open-Bore Pipe + R23 rotated views
    await page.getByTestId('scan-solids-tab-carry').click();
    await page.getByTestId('scan-solids-carry-pipe').click();
    await page.getByTestId('scan-solids-apply').click();
    await expect(page.getByTestId('scan-solids-status')).toContainText('Hollow');
    await harness.setCamera({
      position: { x: 0, y: 0, z: 95 },
      target: { x: 0, y: 0, z: 12 },
      up: { x: 0, y: 1, z: 0 },
      projection: 'perspective',
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-pipe-top-bore.png');
    await harness.setCamera({
      position: { x: 0, y: 0, z: -75 },
      target: { x: 0, y: 0, z: 12 },
      up: { x: 0, y: 1, z: 0 },
      projection: 'perspective',
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-pipe-bottom-bore.png');

    // F5.8 Shell (open both ends) & Split
    await page.getByTestId('scan-solids-carry-shell').click();
    await page.getByTestId('scan-solids-shell-open-both').click();
    await page.getByTestId('scan-solids-apply').click();
    await expect(page.getByTestId('scan-solids-status')).toContainText('Scan Shell');
    await harness.setCamera({
      position: { x: 25, y: -35, z: 65 },
      target: { x: 0, y: 0, z: 10 },
      up: { x: 0, y: 0, z: 1 },
      projection: 'perspective',
      zoom: 1,
    });
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-shell-inside.png');

    await page.getByTestId('scan-solids-carry-split').click();
    await page.getByTestId('scan-solids-apply').click();
    await expect(page.getByTestId('scan-solids-status')).toContainText('capped split');

    // F5.9 Mirror & Pattern ghost sync
    await page.getByTestId('scan-solids-carry-mirror').click();
    await page.getByTestId('scan-solids-apply').click();
    await expect(page.getByTestId('scan-solids-status')).toContainText('Mirrored');
    await page.getByTestId('scan-solids-carry-pattern').click();
    await expect(page.getByTestId('scan-pattern-ghost-ghost-2')).toBeVisible();
    await page.getByTestId('scan-solids-apply').click();
    await expect(page.getByTestId('scan-solids-status')).toContainText('linear pattern');

    // Parts carry-over check
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.waitForTimeout(250);
    await saveShot(page, 'app-scan-re-p7-parts-carryover.png');
    expect(errors).toEqual([]);
  });

  test('keeps Parts+/Relief and Quality Analysis crease-safe on inner screen (752x835)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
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
        buffer: Buffer.from(makeHollowCollarStl(15, 8, 20, 24)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });
    await page.getByTestId('rail-scan-solids').click();
    await page.getByTestId('scan-solids-tab-carry').click();
    const box = await page.getByTestId('scan-solids-panel').boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(376);
    const btnBox = await page.getByTestId('scan-solids-apply').boundingBox();
    expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-re-p7-inner-screen.png');
  });
});
