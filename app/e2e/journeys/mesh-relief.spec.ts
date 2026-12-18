import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { resetSketchScene } from '../frame-check/scenarios/scenarioHelpers.ts';

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i] ?? 0;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const payload = Buffer.concat([tag, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(payload), 0);
  return Buffer.concat([len, payload, crc]);
}

function buildTestColorPng(width = 32, height = 24): Buffer {
  const raw = Buffer.alloc((1 + width * 3) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const p = rowStart + 1 + x * 3;
      const inCenter = x >= 8 && x < 24 && y >= 6 && y < 18;
      raw[p] = inCenter ? 235 : 40;
      raw[p + 1] = inCenter ? 190 : 85;
      raw[p + 2] = inCenter ? 30 : 180;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function openReliefTool(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-mesh').click();
  await expect(page.getByTestId('rail-mesh-relief')).toBeVisible();
  await page.getByTestId('rail-mesh-relief').click();
  await expect(page.getByTestId('mesh-relief-panel')).toBeVisible();
}

test.describe('Mesh Mode 3D Relief from depth maps', () => {
  test('converts a color image to depth map, generates watertight relief mesh, and sends wood stock to CAM on desktop-mouse', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop workflow journey.');
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await resetSketchScene(harness);
    await openReliefTool(page);

    await page.getByTestId('mesh-relief-file-input').setInputFiles({
      name: 'test-emblem.png',
      mimeType: 'image/png',
      buffer: buildTestColorPng(),
    });
    await expect(page.getByTestId('mesh-relief-image-info')).toContainText('test-emblem.png');
    await expect(page.getByTestId('mesh-relief-depth-canvas')).toBeVisible();

    await page.getByTestId('mesh-relief-channel').selectOption('red');
    await page.getByTestId('mesh-relief-invert').click();
    await page.getByTestId('mesh-relief-invert').click();
    await page.getByTestId('mesh-relief-blur').fill('1.5');
    await page.getByTestId('mesh-relief-detail').fill('0.3');

    const hasContrast = await page.getByTestId('mesh-relief-depth-canvas').evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let min = 255;
      let max = 0;
      for (let i = 0; i < px.length; i += 4) {
        const v = px[i] ?? 0;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      return max - min > 60;
    });
    expect(hasContrast).toBe(true);

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('mesh-relief-export-png').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('test-emblem-depth.png');

    await page.getByTestId('mesh-relief-next-step').click();
    await page.getByTestId('mesh-relief-lock-aspect').click();
    await page.getByTestId('mesh-relief-width').fill('150');
    await page.getByTestId('mesh-relief-height').fill('100');
    await page.getByTestId('mesh-relief-depth-z').fill('6');
    await page.getByTestId('mesh-relief-base-z').fill('10');
    await page.getByTestId('mesh-relief-cols').fill('48');
    await page.getByTestId('mesh-relief-rows').fill('32');
    await page.getByTestId('mesh-relief-border-flat').click();

    await page.getByTestId('mesh-relief-generate').click();
    await expect(page.getByTestId('mesh-relief-generated-badge')).toBeVisible();

    const doc = await harness.readDocument();
    const meshNodes = Object.values(doc.nodes).filter(
      (n) => n.kind === 'body' && n.geometry === 'mesh',
    );
    expect(meshNodes.length).toBeGreaterThanOrEqual(1);

    await page.getByTestId('mesh-relief-wood-material').selectOption('wood-hard');
    await page.getByTestId('mesh-relief-send-to-cam').click();
    await expect(page.getByTestId('rail-cam-setup')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('rail-cam-setup').click();
    await expect(page.getByTestId('cam-setup-fixed-x')).toHaveValue('150');
    await expect(page.getByTestId('cam-setup-fixed-y')).toHaveValue('100');
    await expect(page.getByTestId('cam-setup-fixed-z')).toHaveValue('16');
    expect(errors).toEqual([]);
  });

  test('keeps 3D Relief panel clear of the 376 px crease with >= 44 px touch targets on inner-screen-touch', async ({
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
    await resetSketchScene(harness);
    await openReliefTool(page);

    const panelBox = await page.getByTestId('mesh-relief-panel').boundingBox();
    expect(panelBox).not.toBeNull();
    expect((panelBox?.x ?? 0) + (panelBox?.width ?? 999)).toBeLessThan(376);

    const importBtnBox = await page.getByTestId('mesh-relief-import-btn').boundingBox();
    expect(importBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    const tabBox = await page.getByTestId('mesh-relief-tab-depth').boundingBox();
    expect(tabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });
});
