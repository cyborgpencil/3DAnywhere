import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

function makeSyntheticPlyBytes(): Uint8Array {
  const rows: string[] = [];
  for (let zi = 0; zi <= 4; zi += 1) {
    const z = zi * 5;
    for (let ai = 0; ai < 18; ai += 1) {
      const a = (ai / 18) * Math.PI * 2;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      rows.push(
        `${(nx * 20).toFixed(2)} ${(ny * 20).toFixed(2)} ${z.toFixed(2)} ${nx.toFixed(3)} ${ny.toFixed(3)} 0 46 196 198`,
      );
    }
  }
  rows.push('120 110 70 0 0 1 255 138 61', '-120 -110 70 0 0 1 255 138 61');
  const ply = [
    'ply',
    'format ascii 1.0',
    `element vertex ${String(rows.length)}`,
    'property float x',
    'property float y',
    'property float z',
    'property float nx',
    'property float ny',
    'property float nz',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    'end_header',
    ...rows,
    '',
  ].join('\n');
  return new TextEncoder().encode(ply);
}

test.describe('Scan Mode end-to-end journeys', () => {
  test('imports PLY, cleans outliers, crops, decimates, reconstructs, slices to sketch + undo, exports STL, and round-trips .3da on desktop-mouse', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop Scan Mode full journey.');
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

    expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);

    // Switch to Scan Mode (Alt+5) -> Import PLY file via input.
    await page.keyboard.press('Alt+5');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'scan');
    await expect(page.getByTestId('scan-import-panel')).toBeVisible();
    await page.getByTestId('scan-file-input').setInputFiles({
      name: 'bracket-scan.ply',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(makeSyntheticPlyBytes()),
    });

    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-points', '92');

    // Outliner displays imported ScanNode.
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-list')).toContainText('Scan 1');
    await expect(page.getByTestId('outliner-list')).toContainText('92 pts');
    await page.getByTestId('outliner-close').click();

    // Clean outliers via worker job.
    await page.getByTestId('rail-scan-clean').click();
    await expect(page.getByTestId('scan-crop-clean-panel')).toBeVisible();
    await page.getByTestId('scan-clean-apply').click();
    await expect(page.getByTestId('scan-crop-points')).toContainText('90 pts', { timeout: 15_000 });

    // Voxel decimate point cloud.
    await page.getByTestId('rail-scan-decimate').click();
    await expect(page.getByTestId('scan-decimate-panel')).toBeVisible();
    await page.getByTestId('scan-decimate-target').fill('50');
    await page.getByTestId('scan-decimate-apply').click();
    await expect
      .poll(
        async () =>
          Number(
            (await page.getByTestId('world-view-canvas').getAttribute('data-scan-points')) ?? '0',
          ),
        { timeout: 15_000 },
      )
      .toBeLessThan(90);

    // Reconstruct watertight Surface Nets mesh in worker.
    await page.getByTestId('rail-scan-reconstruct').click();
    await expect(page.getByTestId('scan-reconstruct-panel')).toBeVisible();
    await page.getByTestId('scan-recon-depth').fill('5');
    await page.getByTestId('scan-recon-apply').click();
    await expect
      .poll(
        async () =>
          Number(
            (await page.getByTestId('world-view-canvas').getAttribute('data-scan-triangles')) ??
              '0',
          ),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(10);

    // Export standalone STL via To Mesh.
    const dlPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByTestId('rail-scan-to-mesh').click();
    const stlDownload = await dlPromise;
    expect(stlDownload.suggestedFilename()).toMatch(/\.stl$/i);

    // Section slice -> Send to Sketch + 1 undo removes sketch + plane.
    await page.getByTestId('rail-scan-slice').click();
    await expect(page.getByTestId('scan-slice-panel')).toBeVisible();
    await page.getByTestId('scan-slice-offset').fill('10');
    await expect(page.getByTestId('scan-slice-send')).toBeEnabled();
    await page.getByTestId('scan-slice-send').click();
    await expect(page.getByTestId('rail-tool-sketch.line')).toBeVisible();

    const beforeUndoSketchCount = Object.values((await harness.readDocument()).nodes).filter(
      (n) => n.kind === 'sketch',
    ).length;
    expect(beforeUndoSketchCount).toBe(2);
    await page.keyboard.press('Control+z');
    const afterUndoSketchCount = Object.values((await harness.readDocument()).nodes).filter(
      (n) => n.kind === 'sketch',
    ).length;
    expect(afterUndoSketchCount).toBe(1);

    // .3da export & re-import restores ScanNode & binary point cloud cleanly.
    const archiveDlPromise = page.waitForEvent('download', { timeout: 30_000 });
    await page.keyboard.press('Control+s');
    const archiveDl = await archiveDlPromise;
    const archivePath = testInfo.outputPath('scan-roundtrip.3da');
    await archiveDl.saveAs(archivePath);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '0');

    await page.getByTestId('file-open-input').setInputFiles(archivePath);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });
    expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('keeps Scan panel out of the 376 px crease with 44 px touch targets on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch layout check.');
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
    await page.getByTestId('scan-import-sample').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-scan-count', '1', {
      timeout: 30_000,
    });

    await page.getByTestId('rail-scan-decimate').click();
    const panel = page.getByTestId('scan-decimate-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(376);

    const applyBox = await page.getByTestId('scan-decimate-apply').boundingBox();
    expect(applyBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });
});
