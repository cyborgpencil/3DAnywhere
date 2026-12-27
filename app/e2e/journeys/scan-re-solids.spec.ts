import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { createHarnessClient, gotoApp } from '../drivers';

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

/** Closed-wall hollow open-bore collar STL (outer R=15, inner bore R=8, H=18). */
function makeHollowCollarStl(outerR = 15, innerR = 8, height = 18, segs = 28): Uint8Array {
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

/** Closed box STL used as a generic mating block / cutter for hybrid Booleans. */
function makeBoxStl(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
): Uint8Array {
  const x0 = cx - sx * 0.5;
  const x1 = cx + sx * 0.5;
  const y0 = cy - sy * 0.5;
  const y1 = cy + sy * 0.5;
  const z0 = cz - sz * 0.5;
  const z1 = cz + sz * 0.5;
  const tris: number[][][] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    tris.push([a, b, c], [a, c, d]);
  };
  pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  pushQuad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]);
  pushQuad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]);
  pushQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  pushQuad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]);
  return encodeStlTris(tris);
}

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.SCAN_RE_SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

test.describe('Scan Mode Phase 4 — Solids & Hybrid Booleans', () => {
  test('verifies Scan Solids, Hybrid Boolean clearance cut, overlay camera sync, STEP mesh-only warning & R23 bore views', async ({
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
        name: 'mating-block.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeBoxStl(12, 0, 9, 10, 6, 12)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    // Open Scan · Solids and verify Build & Join/Finish tabs.
    await page.getByTestId('rail-scan-solids').click();
    await expect(page.getByTestId('scan-solids-panel')).toBeVisible();
    await expect(page.getByTestId('scan-solids-build-hole')).toBeVisible();
    await expect(page.getByTestId('scan-solids-build-slot')).toBeVisible();
    await expect(page.getByTestId('scan-solids-build-boss')).toBeVisible();
    await saveShot(page, 'app-scan-solids-build-desktop.png');

    await page.getByTestId('scan-solids-tab-join').click();
    await expect(page.getByTestId('scan-solids-join-bridge')).toBeVisible();
    await expect(page.getByTestId('scan-solids-join-loft')).toBeVisible();
    await expect(page.getByTestId('scan-solids-join-fillet')).toBeVisible();

    // Open Hybrid Boolean & verify overlay camera sync (R22.1) + clearance subtract.
    await page.getByTestId('rail-scan-boolean').click();
    await expect(page.getByTestId('scan-hybrid-bool-panel')).toBeVisible();
    await expect(page.getByTestId('scan-hybrid-bool-route-badge')).toContainText(/Mesh-only/);

    await page.getByTestId('scan-hybrid-bool-op-subtract').click();
    await page.getByTestId('scan-hybrid-bool-preset-0.25').click();
    await page.getByTestId('scan-hybrid-bool-target').selectOption({ index: 1 });
    await page.getByTestId('scan-hybrid-bool-tool').selectOption({ index: 2 });

    const badge = page.getByTestId('scan-solids-hybrid-badge');
    await expect(badge).toBeVisible();
    const x0 = Number(await badge.getAttribute('data-screen-x'));
    const y0 = Number(await badge.getAttribute('data-screen-y'));

    const box = await page.getByTestId('world-view-canvas').boundingBox();
    const cx = (box?.x ?? 0) + (box?.width ?? 0) * 0.5;
    const cy = (box?.y ?? 0) + (box?.height ?? 0) * 0.5;
    await page.mouse.move(cx, cy);
    await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 80, cy + 35);
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await expect
      .poll(async () => Number(await badge.getAttribute('data-screen-x')))
      .not.toBeCloseTo(x0, 0);

    await page.mouse.move(cx + 120, cy + 90);
    await page.mouse.wheel(0, -400);
    await page.keyboard.press('Numpad7');
    await page.keyboard.press('Numpad5');
    await expect
      .poll(async () => {
        const px = Number(await badge.getAttribute('data-screen-x'));
        const py = Number(await badge.getAttribute('data-screen-y'));
        return Math.hypot(px - x0, py - y0);
      })
      .toBeGreaterThan(2);

    await page.getByTestId('scan-hybrid-bool-apply').click();
    await expect(page.getByTestId('scan-hybrid-bool-status')).toContainText(/Mesh-only/, {
      timeout: 30_000,
    });
    await saveShot(page, 'app-scan-hybrid-bool-desktop.png');

    // R23 rotated open-bore views: top-down into bore and underside into mouth.
    await page.keyboard.press('Numpad7');
    await saveShot(page, 'app-scan-hybrid-bool-bore-top.png');
    await page.keyboard.press('Control+Numpad7');
    await saveShot(page, 'app-scan-hybrid-bool-bore-underside.png');

    // Carry over to Parts Mode & verify STEP export emits clear mesh-only warning.
    await page.getByTestId('scan-hybrid-bool-open-parts').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-menu')).toBeVisible();
    await page.getByTestId('files-export-step').click();
    await expect(page.getByTestId('toast-bar')).toContainText(/mesh-only.*STL or 3MF/i, {
      timeout: 10_000,
    });

    expect(errors).toEqual([]);
  });

  test('keeps Scan Solids and Hybrid Bool panels crease-safe with >=44px targets on inner-screen-touch', async ({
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
        name: 'collar.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeHollowCollarStl()),
      },
      {
        name: 'block.stl',
        mimeType: 'model/stl',
        buffer: Buffer.from(makeBoxStl(12, 0, 9, 10, 6, 12)),
      },
    ]);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '2', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-boolean').click();
    const panel = page.getByTestId('scan-hybrid-bool-panel');
    await expect(panel).toBeVisible();
    const pBox = await panel.boundingBox();
    expect((pBox?.x ?? 0) + (pBox?.width ?? 0)).toBeLessThanOrEqual(376);
    const btnBox = await page.getByTestId('scan-hybrid-bool-apply').boundingBox();
    expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-scan-hybrid-bool-inner.png');
  });
});
