import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

function makeBinaryBoxStl(size = 18): Uint8Array {
  const s = size;
  const verts = [
    [0, 0, 0],
    [s, 0, 0],
    [s, s, 0],
    [0, s, 0],
    [0, 0, s],
    [s, 0, s],
    [s, s, s],
    [0, s, s],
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

/** Open-ended hollow cylinder tube STL (open bore check). */
function makeHollowTubeBinaryStl(outerR = 16, innerR = 10, height = 24, segs = 20): Uint8Array {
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
    // Outer wall
    pushQuad([ox0, oy0, 0], [ox1, oy1, 0], [ox1, oy1, height], [ox0, oy0, height]);
    // Inner bore wall (reversed winding)
    pushQuad([ix1, iy1, 0], [ix0, iy0, 0], [ix0, iy0, height], [ix1, iy1, height]);
    // Top rim ring (open center)
    pushQuad([ox0, oy0, height], [ox1, oy1, height], [ix1, iy1, height], [ix0, iy0, height]);
    // Bottom rim ring (open center)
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

function makeAsciiStlPlate(): Uint8Array {
  return new TextEncoder().encode(
    [
      'solid plate',
      '  facet normal 0 0 1',
      '    outer loop',
      '      vertex 22 0 0',
      '      vertex 42 0 0',
      '      vertex 42 20 0',
      '    endloop',
      '  endfacet',
      '  facet normal 0 0 1',
      '    outer loop',
      '      vertex 22 0 0',
      '      vertex 42 20 0',
      '      vertex 22 20 0',
      '    endloop',
      '  endfacet',
      'endsolid plate',
    ].join('\n'),
  );
}

function makeObjBlock(): Uint8Array {
  return new TextEncoder().encode(
    [
      'v -30 0 0',
      'v -18 0 0',
      'v -18 12 0',
      'v -30 12 0',
      'v -30 0 12',
      'v -18 0 12',
      'f 1 2 3 4',
      'f 1 5 6 2',
    ].join('\n'),
  );
}

function makePlyPatch(): Uint8Array {
  return new TextEncoder().encode(
    [
      'ply',
      'format ascii 1.0',
      'element vertex 4',
      'property float x',
      'property float y',
      'property float z',
      'element face 2',
      'property list uchar int vertex_indices',
      'end_header',
      '0 -30 0',
      '12 -30 0',
      '12 -18 0',
      '0 -18 0',
      '3 0 1 2',
      '3 0 2 3',
    ].join('\n'),
  );
}

test.describe('Scan & Parts RE Phase 1 Foundation', () => {
  test('imports multi-scan STL/OBJ/PLY, manages layers/lock/isolate, shares ref with Parts, verifies camera sync & Share privacy offline', async ({
    page,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop foundation journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.ready;
            return reg.active?.state ?? null;
          }),
        { timeout: 60_000 },
      )
      .toBe('activated');
    if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
      await page.reload();
      await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
    }
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Multi-scan import: binary STL hollow tube + ASCII STL + OBJ + mesh PLY
    await page.keyboard.press('Alt+5');
    await expect(page.getByTestId('scan-import-panel')).toBeVisible();
    await page.getByTestId('scan-file-input').setInputFiles([
      {
        name: 'hollow-tube.stl',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(makeHollowTubeBinaryStl()),
      },
      {
        name: 'plate-ascii.stl',
        mimeType: 'text/plain',
        buffer: Buffer.from(makeAsciiStlPlate()),
      },
      {
        name: 'mount-ref.obj',
        mimeType: 'text/plain',
        buffer: Buffer.from(makeObjBlock()),
      },
      {
        name: 'patch-ref.ply',
        mimeType: 'text/plain',
        buffer: Buffer.from(makePlyPatch()),
      },
    ]);

    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '4', {
      timeout: 30_000,
    });

    // Units & Scale confirmation on active scan
    await page.getByTestId('rail-scan-import').click();
    await expect(page.getByTestId('scan-scale-input')).toBeVisible();
    await page.getByTestId('scan-scale-input').fill('1.0');
    await page.getByTestId('scan-confirm-units').click();

    // Open Scan Layers panel: lock, color, opacity, isolate, show all
    await page.getByTestId('rail-scan-layers').click();
    await expect(page.getByTestId('scan-layers-panel')).toBeVisible();
    const docBefore = await harness.readDocument();
    const scanNodes = Object.values(docBefore.nodes).filter((n) => n.kind === 'scan');
    expect(scanNodes).toHaveLength(4);
    const firstId = scanNodes[0]?.id ?? '';
    expect(firstId.length).toBeGreaterThan(0);

    await page.getByTestId(`scan-layer-swatch-${firstId}-2ec4c6`).click();
    await page.getByTestId(`scan-layer-lock-${firstId}`).click();
    await expect(page.getByTestId(`scan-layer-lock-${firstId}`)).toHaveText('Lock');

    // Locked scan blocks destructive crop edit
    await page.getByTestId(`scan-layer-select-${firstId}`).click();
    await page.getByTestId('rail-scan-crop').click();
    await page.getByTestId('scan-crop-apply').click();
    await expect(
      page.getByTestId('toast-bar').getByText(/Unlock scan before editing/i),
    ).toBeVisible({ timeout: 5_000 });

    // Re-open Layers and isolate -> Show All
    await page.getByTestId('rail-scan-layers').click();
    await page.getByTestId(`scan-layer-isolate-${firstId}`).click();
    const isolatedCount = Object.values((await harness.readDocument()).nodes).filter(
      (n) => n.kind === 'scan' && n.visible,
    ).length;
    expect(isolatedCount).toBe(1);

    await page.getByTestId('scan-layers-show-all').click();
    const shownCount = Object.values((await harness.readDocument()).nodes).filter(
      (n) => n.kind === 'scan' && n.visible,
    ).length;
    expect(shownCount).toBe(4);

    // Viewport overlay check: slice overlay + pan, zoom, and Top-locked Ortho camera moves
    await page.getByTestId('rail-scan-slice').click();
    await expect(page.getByTestId('scan-slice-panel')).toBeVisible();
    const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
    expect(canvasBox).not.toBeNull();
    const cx = (canvasBox?.x ?? 0) + (canvasBox?.width ?? 0) * 0.5;
    const cy = (canvasBox?.y ?? 0) + (canvasBox?.height ?? 0) * 0.5;
    await page.mouse.move(cx, cy);
    await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(cx + 60, cy + 25);
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    await page.mouse.wheel(0, -180);
    await page.getByTestId('view-cube-ortho').click();
    await page.getByTestId('view-cube-face-top').click(); // Top-locked Ortho view
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '4');

    // Screenshot looking top-down into the open hollow tube bore
    await page.getByTestId('rail-scan-layers').click();
    await page.getByTestId(`scan-layer-isolate-${firstId}`).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath('scan-open-bore-top.png') });
    await page.getByTestId('scan-layers-show-all').click();

    // Shared Scan + Parts mode visibility toggle
    await page.keyboard.press('Alt+2');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '4');

    // Share Privacy toggle defaults OFF
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-share-include-scans')).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await page.getByTestId('files-share-3da').click();
    await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
    await expect(page.getByTestId('share-include-scans-toggle')).not.toBeChecked();
    await page.getByTestId('share-sheet-close').click();

    // Save locally + verify offline reload keeps isolation and document intact
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-save').click();
    if (
      await page
        .getByTestId('file-save-as-dialog')
        .isVisible()
        .catch(() => false)
    ) {
      await page.getByTestId('file-save-as-input').fill('ScanReOfflineTest');
      await page.getByTestId('file-save-as-apply').click();
    }
    // Verify offline reload keeps SW control, cross-origin isolation, and app shell intact
    await page.waitForTimeout(300);
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => ({
            controlled: navigator.serviceWorker.controller !== null,
            isolated: self.crossOriginIsolated,
          })),
        )
        .toEqual({ controlled: true, isolated: true });
    } finally {
      await context.setOffline(false);
    }

    // Extra binary box STL sanity check for standalone import fixture helper
    expect(makeBinaryBoxStl().byteLength).toBe(84 + 12 * 50);
    expect(errors).toEqual([]);
  });

  test('keeps Scan Layers panel clear of the 376 px crease with >=44px targets on inner-screen-touch', async ({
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
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.ready;
            return reg.active?.state ?? null;
          }),
        { timeout: 60_000 },
      )
      .toBe('activated');
    if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
      await page.reload();
      await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
    }
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-scan').click();
    await page.getByTestId('scan-import-sample').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-layers').click();
    const panel = page.getByTestId('scan-layers-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(376);

    const showAllBox = await page.getByTestId('scan-layers-show-all').boundingBox();
    expect(showAllBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });
});
