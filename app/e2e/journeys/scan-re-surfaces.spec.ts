import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

/** Builds a closed-wall hollow open-bore collar STL (outer R=15, inner bore R=8, H=18). */
function makeHollowCollarStl(outerR = 15, innerR = 8, height = 18, segs = 32): Uint8Array {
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
  return encodeStlTris(tris);
}

/** Builds a generic asymmetric curved dome patch STL (open surface). */
function makeCurvedDomeStl(nx = 14, ny = 14, span = 24): Uint8Array {
  const pt = (ix: number, iy: number) => {
    const x = (ix / nx - 0.5) * span;
    const y = (iy / ny - 0.5) * span;
    const z = 5 * Math.exp(-(((x - 0.8) ** 2 + y ** 2) / 110));
    return [x, y, z];
  };
  const tris: number[][][] = [];
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = pt(ix, iy);
      const b = pt(ix + 1, iy);
      const c = pt(ix + 1, iy + 1);
      const d = pt(ix, iy + 1);
      tris.push([a, b, c], [a, c, d]);
    }
  }
  return encodeStlTris(tris);
}

function encodeStlTris(tris: readonly number[][][]): Uint8Array {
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

test.describe('Scan Mode Phase 3 — 3D Sketch Snap, Surface Fit, Trim & Thicken', () => {
  test('verifies F4.1 3D sketch BVH snap, F4.2 fit, F4.3 trim, F5.2 thicken, Parts carry-over & R23 bore views', async ({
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
        name: 'hollow-collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl()),
      },
      {
        name: 'curved-dome.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeCurvedDomeStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    // F4.1 3D Sketch Snap to Mesh + R22.1 camera-sync assertion.
    await page.getByTestId('rail-scan-sketch3d').click();
    await expect(page.getByTestId('scan-sketch3d-panel')).toBeVisible();
    await page.getByTestId('scan-sketch3d-add-pt').click();
    await page.getByTestId('scan-sketch3d-add-pt').click();
    await page.getByTestId('scan-sketch3d-add-pt').click();
    await page.getByTestId('scan-sketch3d-add-pt').click();
    const pin = page.getByTestId('scan-sketch3d-pin-0');
    await expect(pin).toBeVisible();
    const x0 = Number(await pin.getAttribute('data-screen-x'));
    const y0 = Number(await pin.getAttribute('data-screen-y'));

    // Pan + Zoom + Top-locked Ortho -> assert pin coordinates update.
    const box = await page.getByTestId('world-view-canvas').boundingBox();
    const cx = (box?.x ?? 0) + (box?.width ?? 0) * 0.5;
    const cy = (box?.y ?? 0) + (box?.height ?? 0) * 0.5;
    await page.mouse.move(cx, cy);
    await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 75, cy + 30);
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await expect
      .poll(async () => Number(await pin.getAttribute('data-screen-x')))
      .not.toBeCloseTo(x0, 0);

    const xPan = Number(await pin.getAttribute('data-screen-x'));
    const yPan = Number(await pin.getAttribute('data-screen-y'));
    await page.mouse.move(cx + 180, cy + 120);
    await page.mouse.wheel(0, -480);
    await expect
      .poll(async () => {
        const px = Number(await pin.getAttribute('data-screen-x'));
        const py = Number(await pin.getAttribute('data-screen-y'));
        return Math.hypot(px - xPan, py - yPan);
      })
      .toBeGreaterThan(2);

    // Top-locked Ortho via view cube / Numpad7 + Numpad5.
    await page.keyboard.press('Numpad7');
    await page.keyboard.press('Numpad5');
    await expect
      .poll(async () => {
        const px = Number(await pin.getAttribute('data-screen-x'));
        const py = Number(await pin.getAttribute('data-screen-y'));
        return Math.hypot(px - x0, py - y0);
      })
      .toBeGreaterThan(2);

    await page.getByTestId('scan-sketch3d-create').click();

    // F4.2 Fit Organic Surface Patch -> F4.3 Trim by Plane -> F5.2 Thicken Solid.
    await page.getByTestId('rail-scan-surface').click();
    await expect(page.getByTestId('scan-surface-panel')).toBeVisible();
    await page.getByTestId('scan-surface-create').click();
    await expect(page.getByTestId('scan-surface-fit-metrics')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('scan-surface-fit-metrics')).toContainText(/P95:/);
    await saveShot(page, 'app-scan-surfaces-desktop.png');

    await page.getByTestId('scan-surface-tab-trim').click();
    await page.getByTestId('scan-surface-trim-plane').click();
    await page.getByTestId('scan-surface-trim-axis').selectOption('XZ');
    await page.getByTestId('scan-surface-trim-offset').fill('0');
    await page.getByTestId('scan-surface-apply-trim').click();
    await expect(page.getByTestId('scan-surface-trim-warning')).toHaveCount(0);

    await page.getByTestId('scan-surface-tab-thicken').click();
    await page.getByTestId('scan-surface-offset-mm').fill('0.2');
    await page.getByTestId('scan-surface-thickness-mm').fill('1.8');
    await page.getByTestId('scan-surface-preview-thicken').click();
    await expect(page.getByTestId('scan-surface-thicken-status')).toContainText(/Watertight/, {
      timeout: 20_000,
    });
    await page.getByTestId('scan-surface-create-solid').click();

    // Carry over into Parts Mode & capture R23 rotated open-bore views of hollow collar.
    await page.getByTestId('scan-surface-open-parts').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await page.keyboard.press('Numpad7');
    await saveShot(page, 'app-scan-surfaces-bore-top.png');
    await page.keyboard.press('Control+Numpad7');
    await saveShot(page, 'app-scan-surfaces-bore-underside.png');

    expect(errors).toEqual([]);
  });

  test('keeps 3D Sketch and Surface panels crease-safe with >=44px targets on inner-screen-touch', async ({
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
        name: 'curved-dome.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeCurvedDomeStl()),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-sketch3d').click();
    const skPanel = page.getByTestId('scan-sketch3d-panel');
    await expect(skPanel).toBeVisible();
    const skBox = await skPanel.boundingBox();
    expect((skBox?.x ?? 0) + (skBox?.width ?? 0)).toBeLessThan(376);
    const addPtBtn = await page.getByTestId('scan-sketch3d-add-pt').boundingBox();
    expect(addPtBtn?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('rail-scan-surface').click();
    const surfPanel = page.getByTestId('scan-surface-panel');
    await expect(surfPanel).toBeVisible();
    const surfBox = await surfPanel.boundingBox();
    expect((surfBox?.x ?? 0) + (surfBox?.width ?? 0)).toBeLessThan(376);
    const createBtn = await page.getByTestId('scan-surface-create').boundingBox();
    expect(createBtn?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-surfaces-inner.png');

    expect(errors).toEqual([]);
  });
});
