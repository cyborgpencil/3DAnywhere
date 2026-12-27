import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

/**
 * Builds a binary STL for an open-ended single-wall hollow tube (24 radial segments, 3 height bands)
 * with ONE omitted middle-band 4-edge side quad (small dropout hole) plus TWO tiny floating debris tris.
 */
function makeOpenTubeWithHoleAndDebrisStl(segs = 24, radius = 18, height = 36): Uint8Array {
  const tris: number[][][] = [];
  const ringPt = (r: number, i: number): number[] => {
    const z = (r / 3) * height;
    const a = ((i % segs) / segs) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius, z];
  };
  for (let r = 0; r < 3; r += 1) {
    for (let i = 0; i < segs; i += 1) {
      if (r === 1 && i === 0) continue; // enclosed 4-edge small side hole
      const a = ringPt(r, i);
      const b = ringPt(r, i + 1);
      const c = ringPt(r + 1, i);
      const d = ringPt(r + 1, i + 1);
      tris.push([a, b, d], [a, d, c]);
    }
  }
  // Floating debris fragment 1
  tris.push([
    [34, 0, 12],
    [38, 0, 12],
    [36, 4, 14],
  ]);
  // Floating debris fragment 2
  tris.push([
    [-34, 0, 18],
    [-30, 0, 18],
    [-32, 4, 20],
  ]);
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

async function readPinPos(page: Page, testId = 'scan-marker-pin-0') {
  const el = page.getByTestId(testId);
  await expect(el).toBeVisible({ timeout: 10_000 });
  const x = Number(await el.getAttribute('data-anchor-x'));
  const y = Number(await el.getAttribute('data-anchor-y'));
  return { x, y };
}

test.describe('Scan & Parts RE Phase 2 Cleanup', () => {
  test('verifies F1.2 Select, F1.3 Fragments/Clip, F1.4 Diagnostics/Repair (open bore kept), and F1.5 Tolerance Decimation', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop cleanup journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.keyboard.press('Alt+5');
    await expect(page.getByTestId('scan-import-panel')).toBeVisible();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'tube-cleanup.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeOpenTubeWithHoleAndDebrisStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    // F1.3 — Floating fragments preview + live camera sync + remove
    await page.getByTestId('rail-scan-clean').click();
    await expect(page.getByTestId('scan-crop-clean-panel')).toBeVisible();
    await page.getByTestId('scan-frag-preview').click();
    await expect(page.getByTestId('scan-frag-status')).toContainText('2 floating fragment');
    const pinBefore = await readPinPos(page);

    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    const cx = (canvasBox?.x ?? 0) + (canvasBox?.width ?? 0) * 0.5;
    const cy = (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) * 0.5;
    await page.mouse.move(cx, cy);
    await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 70, cy + 30);
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await page.waitForTimeout(150);
    const pinAfterPan = await readPinPos(page);
    expect(Math.hypot(pinAfterPan.x - pinBefore.x, pinAfterPan.y - pinBefore.y)).toBeGreaterThan(2);

    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(150);
    const pinAfterZoom = await readPinPos(page);
    expect(
      Math.hypot(pinAfterZoom.x - pinAfterPan.x, pinAfterZoom.y - pinAfterPan.y),
    ).toBeGreaterThan(1);

    await page.getByTestId('view-cube-ortho').click();
    await page.getByTestId('view-cube-face-top').click();
    await page.waitForTimeout(250);
    const pinAfterTop = await readPinPos(page);
    expect(
      Math.hypot(pinAfterTop.x - pinAfterZoom.x, pinAfterTop.y - pinAfterZoom.y),
    ).toBeGreaterThan(1);

    await page.getByTestId('scan-frag-remove').click();
    await expect(page.getByTestId('scan-frag-status')).toContainText('0 floating fragment');

    // F1.2 — Interactive region selection + Grow+ + Hide/Show All + Save Set (Schema 19)
    await page.getByTestId('rail-scan-select').click();
    await expect(page.getByTestId('scan-select-panel')).toBeVisible();
    await page.getByTestId('scan-select-seed-center').click();
    await page.getByTestId('scan-select-grow').click();
    await expect(page.getByTestId('scan-select-count')).not.toContainText('Selected: 0 tris');
    await page.getByTestId('scan-select-save-set').click();
    await page.getByTestId('scan-select-hide').click();
    await expect(page.getByTestId('scan-select-count')).not.toContainText('Hidden: 0 tris');
    await page.getByTestId('scan-select-show-all').click();
    await expect(page.getByTestId('scan-select-count')).toContainText('Hidden: 0 tris');

    // F1.4 — Diagnostics & Repair (fill ONLY small 4-edge hole; keep BOTH 24-edge bore rims open)
    await page.getByTestId('rail-scan-repair').click();
    await expect(page.getByTestId('scan-repair-panel')).toBeVisible();
    await expect(page.getByTestId('scan-repair-holes')).toHaveText('3', { timeout: 15_000 });
    await page.getByTestId('scan-repair-max-edges').fill('8');
    await page.getByTestId('scan-repair-fill-small').click();
    await expect(page.getByTestId('toast-bar')).toContainText(/Filled 1 hole/i, {
      timeout: 15_000,
    });
    await expect(page.getByTestId('scan-repair-holes')).toHaveText('2', { timeout: 15_000 });
    await page.getByTestId('scan-repair-fix-normals').click();
    await page.getByTestId('scan-repair-smooth-apply').click();

    // Rotate/snap slightly angled from top-down looking directly into the hollow tube bore
    await page.getByTestId('view-cube-persp').click();
    await page.getByTestId('view-cube-face-top').click();
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 40, cy + 95);
    await page.mouse.up({ button: 'middle' });
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath('scan-cleanup-open-bore-top.png') });

    // F1.5 — Tolerance decimation presets + Preview + deviation readout + Apply
    await page.getByTestId('rail-scan-decimate').click();
    await expect(page.getByTestId('scan-decimate-panel')).toBeVisible();
    await page.getByTestId('scan-decimate-preset-medium').click();
    await page.getByTestId('scan-decimate-tolerance').fill('0.5');
    await page.getByTestId('scan-decimate-preview').click();
    await expect(page.getByTestId('scan-decimate-deviation')).toContainText('Max:', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('scan-decimate-deviation')).toContainText('RMS:');
    await page.getByTestId('scan-decimate-apply').click();
    await expect(page.getByTestId('toast-bar')).toContainText(/Decimated mesh/i, {
      timeout: 15_000,
    });

    // Shared project across Scan & Parts + Schema 19 persisted selections & RE feature records
    const doc = await harness.readDocument();
    expect(doc.scanRe?.selections?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(doc.scanRe?.features?.length ?? 0).toBeGreaterThanOrEqual(1);
    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1');
    expect(errors).toEqual([]);
  });

  test('keeps Scan Select and Repair panels crease-safe (<376px) with >=44px targets on inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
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
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'tube-inner.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeOpenTubeWithHoleAndDebrisStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-select').click();
    const selPanel = page.getByTestId('scan-select-panel');
    await expect(selPanel).toBeVisible();
    const selBox = await selPanel.boundingBox();
    expect((selBox?.x ?? 0) + (selBox?.width ?? 0)).toBeLessThan(376);
    const growBtnBox = await page.getByTestId('scan-select-grow').boundingBox();
    expect(growBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('rail-scan-repair').click();
    const repPanel = page.getByTestId('scan-repair-panel');
    await expect(repPanel).toBeVisible();
    const repBox = await repPanel.boundingBox();
    expect((repBox?.x ?? 0) + (repBox?.width ?? 0)).toBeLessThan(376);
    const fillBtnBox = await page.getByTestId('scan-repair-fill-small').boundingBox();
    expect(fillBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });
});
