import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ ((c & 1) !== 0 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.byteLength);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.byteLength, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.byteLength, crc32(out.subarray(4, 8 + data.byteLength)), false);
  return out;
}

function createLogoBoxPng(width = 120, height = 120): Uint8Array {
  const stride = 1 + width * 4;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = y * stride + 1 + x * 4;
      const inRect = x >= 25 && x <= 95 && y >= 25 && y <= 95;
      const inSpeck = x >= 10 && x <= 11 && y >= 10 && y <= 11;
      const lum = inRect || inSpeck ? 18 : 250;
      raw[idx] = lum;
      raw[idx + 1] = lum;
      raw[idx + 2] = lum;
      raw[idx + 3] = 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width, false);
  dv.setUint32(4, height, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = deflateSync(raw);
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const parts = [
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((acc, p) => acc + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function dropPngOnCanvas(page: Page, fileName: string, bytes: Uint8Array): Promise<void> {
  await page.getByTestId('app-canvas').evaluate(
    async (target, payload) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(payload.data)], payload.name, { type: 'image/png' }));
      target.dispatchEvent(
        new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      await Promise.resolve();
    },
    { name: fileName, data: Array.from(bytes) },
  );
}

test.describe('SVG mode (Alt+4) and worker-backed Image Trace', () => {
  test('enters SVG mode via Alt+4, traces raster rectangle with Drawing Auto straighten, undoes in 1 step, and transitions to Extrude', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse trace workflow.');
    test.setTimeout(120_000);

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Mode dropdown lists SVG (Alt+4) and keyboard Alt+4 switches into SVG mode.
      await page.getByTestId('mode-dropdown').click();
      await expect(page.getByTestId('mode-svg')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Alt+4');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');
      await expect(page.getByTestId('rail-svg-layers')).toBeVisible();

      const svgRailIds = await page
        .locator('nav.rail--left [data-testid^="rail-"]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
      expect(svgRailIds).toEqual([
        'rail-svg-layers',
        'rail-svg-offset',
        'rail-svg-hatch',
        'rail-svg-stroke-outline',
        'rail-svg-combine-regions',
        'rail-svg-trace',
        'rail-svg-extrude',
        'rail-svg-machine',
        'rail-features',
      ]);
      await expect(page.getByTestId('rail-svg-extrude')).toBeDisabled();

      // Drop raster PNG into active sketch & open Image Trace panel.
      await dropPngOnCanvas(page, 'logo-box.png', createLogoBoxPng());
      await expect
        .poll(
          async () =>
            Object.values((await harness.readDocument()).nodes).filter((n) => n.kind === 'image')
              .length,
        )
        .toBe(1);

      await page.getByTestId('rail-svg-trace').click();
      await expect(page.getByTestId('trace-panel')).toBeVisible();
      await expect(page.getByTestId('trace-apply')).toBeDisabled();

      // Draw closed boundary enclosing the dark logo box (-37..37 px) clear of right-side TracePanel.
      await driver.tap({ dx: -100, dy: 100 });
      await driver.tap({ dx: 90, dy: 100 });
      await driver.tap({ dx: 90, dy: -100 });
      await driver.tap({ dx: -100, dy: -100 });
      await driver.tap({ dx: -100, dy: 100 });

      await expect(page.getByTestId('trace-boundary-polygon')).toBeAttached();
      await page.getByTestId('trace-preset-drawing').click();
      await expect(page.getByTestId('trace-check-straighten')).toBeChecked();
      await expect(page.getByTestId('trace-check-skiptext')).toBeChecked();
      await expect(page.getByTestId('trace-preview-paths')).toBeAttached({ timeout: 20_000 });
      expect(await page.getByTestId('trace-hv-badge').count()).toBeGreaterThanOrEqual(4);
      await expect(page.getByTestId('trace-apply')).toBeEnabled();

      await page.getByTestId('trace-apply').click();
      await expect(page.getByTestId('trace-panel')).toBeHidden();
      await expect(page.getByTestId('rail-svg-extrude')).toBeEnabled();

      const afterApply = await harness.readDocument();
      const skAfter = afterApply.nodes[afterApply.activeSketchId ?? ''];
      if (skAfter?.kind !== 'sketch') throw new Error('Expected active sketch after trace apply');
      expect(Object.keys(skAfter.entities).length).toBeGreaterThan(0);
      expect(Object.keys(skAfter.constraints).length).toBeGreaterThanOrEqual(4);

      // Single undo removes all traced entities and constraints cleanly.
      await page.keyboard.press('Control+z');
      await expect
        .poll(async () => {
          const d = await harness.readDocument();
          const sk = d.nodes[d.activeSketchId ?? ''];
          return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
        })
        .toBe(0);
    } finally {
      await driver.dispose();
    }
  });

  test('keeps Trace panel right of x=376 fold crease with 44 px targets on inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen layout check.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.deactivateTool('discard');

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-svg').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'svg');

    const traceBtnBox = await page.getByTestId('rail-svg-trace').boundingBox();
    expect(traceBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.getByTestId('rail-svg-trace').click();
    const panelBox = await page.getByTestId('trace-panel').boundingBox();
    expect(panelBox?.x ?? 0).toBeGreaterThanOrEqual(376);
  });
});
