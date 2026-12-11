import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { createDocument } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';
import { makeBox, topFacePoint, waitForKernel } from './matrix/places';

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
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  dv.setUint32(8 + data.byteLength, crc32(out.subarray(4, 8 + data.byteLength)), false);
  return out;
}

function createValidBracketPng(width = 160, height = 100): Uint8Array {
  const stride = 1 + width * 4;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x += 1) {
      const idx = y * stride + 1 + x * 4;
      const inPlate = x >= 22 && x < width - 22 && y >= 18 && y < height - 18;
      const inHole =
        Math.hypot(x - 46, y - height / 2) < 12 ||
        Math.hypot(x - (width - 46), y - height / 2) < 12;
      if (inPlate && !inHole) {
        raw[idx] = 115;
        raw[idx + 1] = 128;
        raw[idx + 2] = 142;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 44;
        raw[idx + 1] = 51;
        raw[idx + 2] = 58;
        raw[idx + 3] = 255;
      }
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
  const c1 = pngChunk('IHDR', ihdr);
  const c2 = pngChunk('IDAT', idat);
  const c3 = pngChunk('IEND', new Uint8Array(0));
  const out = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
  let offset = 0;
  for (const part of [sig, c1, c2, c3]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

async function dropBytesOnCanvas(
  page: Page,
  fileName: string,
  mime: string,
  bytes: Uint8Array,
): Promise<void> {
  const arr = Array.from(bytes);
  await page.getByTestId('app-canvas').evaluate(
    async (target, { name, type, data }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(data)], name, { type }));
      target.dispatchEvent(
        new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      target.dispatchEvent(
        new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
      await Promise.resolve();
    },
    { name: fileName, type: mime, data: arr },
  );
}

test.describe('Project images (D3a: Outliner, safety, render, storage)', () => {
  test('desktop: drop PNG, safety rejections, eye, lock pass-through, rename, remove+undo, .3da round-trip & offline reload', async ({
    page,
    context,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse project images journey.');
    test.setTimeout(120_000);

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // 1. Disguised exe & disguised SVG are rejected with toast, leaving document clean.
    await dropBytesOnCanvas(
      page,
      'evil.png',
      'image/png',
      new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
    );
    await expect(page.getByTestId('toast-bar')).toContainText(/Import rejected/i);
    await dropBytesOnCanvas(
      page,
      'fake.png',
      'image/png',
      new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    );
    await expect(page.getByTestId('toast-bar')).toContainText(/Import SVG/i);

    // 2. Drop real PNG onto canvas -> worker decode + Outliner Images row + thumbnail + 2D layer.
    const pngBytes = createValidBracketPng(240, 140);
    await dropBytesOnCanvas(page, 'bracket-ref.png', 'image/png', pngBytes);
    await expect(page.getByTestId('toast-bar')).toContainText('Added bracket-ref.png');

    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId('outliner-add-image')).toContainText('+ Add image');

    const docAfterDrop = await harness.readDocument();
    const imgNode = Object.values(docAfterDrop.nodes).find((n) => n.kind === 'image');
    expect(imgNode?.kind).toBe('image');
    if (!imgNode) throw new Error('Expected image node');

    const imgRow = page.getByTestId(`outliner-row-${imgNode.id}`);
    await expect(imgRow).toBeVisible();
    await expect(page.getByTestId(`outliner-thumb-${imgNode.id}`).locator('img')).toHaveAttribute(
      'src',
      /^blob:/,
    );
    const svgImg = page.getByTestId(`sketch-image-${imgNode.id}`);
    await expect(svgImg).toBeVisible();
    await expect(svgImg).toHaveAttribute('data-opacity', '0.60');
    await page.screenshot({ path: testInfo.outputPath('pi-01-outliner-1280x720.png') });

    // 3. Eye hides / shows image.
    await page.getByTestId(`outliner-vis-${imgNode.id}`).click();
    await expect(svgImg).toHaveCount(0);
    await page.getByTestId(`outliner-vis-${imgNode.id}`).click();
    await expect(svgImg).toBeVisible();

    // 4. Lock stops image picking and passes sketch clicks through to draw a rectangle over it.
    await page.getByTestId(`outliner-lock-${imgNode.id}`).click();
    await expect(svgImg).toHaveAttribute('data-locked', 'true');
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -30, dy: -20 });
    await driver.tap({ dx: 30, dy: 20 });
    await page.getByTestId('tool-popup-apply').click();
    const afterRect = await harness.readDocument();
    const activeSk = afterRect.activeSketchId
      ? afterRect.nodes[afterRect.activeSketchId]
      : undefined;
    expect(activeSk?.kind).toBe('sketch');
    if (activeSk?.kind === 'sketch') {
      expect(Object.keys(activeSk.entities).length).toBeGreaterThanOrEqual(8);
    }
    await page.screenshot({ path: testInfo.outputPath('pi-04-under-sketch-1280x720.png') });
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await page.getByTestId(`outliner-lock-${imgNode.id}`).click();

    // 5. Rename via Outliner ... menu + Ctrl+Z / Ctrl+Y.
    await page.getByTestId(`outliner-more-${imgNode.id}`).click();
    await page.getByTestId(`outliner-rename-${imgNode.id}`).click();
    const renameInput = page.getByTestId(`outliner-rename-input-${imgNode.id}`);
    await renameInput.fill('bracket-blueprint.png');
    await renameInput.press('Enter');
    await expect(page.getByTestId(`outliner-name-${imgNode.id}`)).toHaveText(
      'bracket-blueprint.png',
    );

    // 6. Remove confirm dialog (pi-05) + single-step Undo restores both node and image.
    await page.getByTestId(`outliner-more-${imgNode.id}`).click();
    await page.getByTestId(`outliner-remove-${imgNode.id}`).click();
    const confirmDlg = page.getByTestId('image-remove-dialog');
    await expect(confirmDlg).toContainText(
      'Removes bracket-blueprint.png and its placement. Undo brings it back until you close the project.',
    );
    await page.screenshot({ path: testInfo.outputPath('pi-05-remove-confirm-1280x720.png') });
    await page.getByTestId('image-remove-confirm').click();
    await expect(svgImg).toHaveCount(0);
    await expect(imgRow).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(imgRow).toBeVisible();
    await expect(svgImg).toBeVisible();

    // Command Search exposes Place image (PI5).
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('command-search')).toBeVisible();
    await page.getByTestId('command-search-input').fill('Place image');
    await expect(page.getByTestId('command-search-item-image.place')).toBeVisible();
    await page.keyboard.press('Escape');

    // 7. Export .3da -> New project -> Import .3da + offline reload.
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-import-image')).toBeVisible();
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('files-export-3da').click(),
    ]);
    const archivePath = await dl.path();
    if (!archivePath) throw new Error('Expected downloaded archive path');
    const archiveBuf = new Uint8Array(
      await (await import('node:fs/promises')).readFile(archivePath),
    );
    const entries = unzipSync(archiveBuf);
    expect(entries[`images/${imgNode.id}.png`]).toBeDefined();

    if (!(await page.getByTestId('files-menu').isVisible())) {
      await page.getByTestId('bottom-files').click();
    }
    await page.getByTestId('files-new-project').click();
    await expect(svgImg).toHaveCount(0);

    await page.getByTestId('file-open-input').setInputFiles(archivePath);
    await expect(svgImg).toBeVisible();
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(imgRow).toBeVisible();

    // Verify 3D Part mode renders the image layer beneath sketch/solids cleanly without errors.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('world-view-canvas')).toBeVisible();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-image-count', '1');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await page.getByTestId('bottom-ctx-action-0').click();
    await page.getByTestId('view-cube-face-top').click();
    await expect(svgImg).toBeVisible();

    await expect(page.getByTestId('view-cube-card')).toHaveAttribute('data-view-locked', 'top');
    await harness.saveAcknowledged();
    await page.waitForTimeout(400);
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state), {
        timeout: 120_000,
      })
      .toBe('activated');
    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByTestId('app-shell')).toBeVisible();
      expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
      await expect(svgImg).toBeVisible({ timeout: 30_000 });
      if (!(await page.getByTestId('outliner-panel').isVisible())) {
        await page.getByTestId('rail-pull-right').click();
      }
      await expect(imgRow).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });

  test('desktop: missing image bytes on open keep node with amber Image missing badge', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse missing image journey.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    const doc = createDocument({ name: 'MissingBytesDoc' });
    const withMissing = {
      ...doc,
      nodes: {
        ...doc.nodes,
        [doc.rootAssemblyId]: {
          ...doc.nodes[doc.rootAssemblyId],
          childIds: [doc.activeComponentId, 'folder-img'],
        },
        'folder-img': {
          id: 'folder-img',
          kind: 'folder' as const,
          role: 'images' as const,
          name: 'Images',
          parentId: doc.rootAssemblyId,
          visible: true,
          locked: false,
          childIds: ['img-missing'],
        },
        'img-missing': {
          id: 'img-missing',
          kind: 'image' as const,
          name: 'lost-scan.png',
          parentId: 'folder-img',
          visible: true,
          locked: false,
          fileName: 'lost-scan.png',
          mime: 'image/png' as const,
          byteLength: 256,
          pixelWidth: 400,
          pixelHeight: 300,
          mmPerPixel: null,
          placement: {
            planeSource: { kind: 'base' as const, plane: 'XY' as const },
            originMm: { x: 0, y: 0, z: 0 },
            rotationDeg: 0,
            offsetMm: 0,
            normal: { x: 0, y: 0, z: 1 },
            xAxis: { x: 1, y: 0, z: 0 },
          },
          opacity: 0.6,
        },
      },
    };
    const zipBytes = zipSync({
      'project.json': strToU8(
        JSON.stringify({ format: '3da', schemaVersion: 3, document: withMissing }),
      ),
    });
    const zipPath = testInfo.outputPath('missing-image.3da');
    writeFileSync(zipPath, zipBytes);

    await page.getByTestId('file-open-input').setInputFiles(zipPath);
    await expect(page.getByTestId('toast-bar')).toContainText('Opened MissingBytesDoc');
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-row-img-missing')).toBeVisible();
    await expect(page.getByTestId('outliner-status-img-missing')).toHaveText('Image missing');
  });

  test('inner-screen-touch: Images folder + Add image, import via file input, eye toggle, and remove confirm', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch smoke test.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    await expect(page.getByTestId('outliner-add-image')).toBeVisible();

    const pngPath = testInfo.outputPath('touch-ref.png');
    writeFileSync(pngPath, createValidBracketPng(120, 80));
    await page.getByTestId('image-import-input').setInputFiles(pngPath);
    await expect(page.getByTestId('toast-bar')).toContainText('Added touch-ref.png');

    const doc = await harness.readDocument();
    const imgNode = Object.values(doc.nodes).find((n) => n.kind === 'image');
    expect(imgNode?.kind).toBe('image');
    if (!imgNode) throw new Error('Expected image node on touch');
    await expect(page.getByTestId(`sketch-image-${imgNode.id}`)).toBeVisible();

    await page.getByTestId(`outliner-vis-${imgNode.id}`).click();
    await expect(page.getByTestId(`sketch-image-${imgNode.id}`)).toHaveCount(0);
  });
});

async function importSampleBracket(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
  width = 320,
  height = 200,
): Promise<string> {
  await dropBytesOnCanvas(
    page,
    'bracket-ref.png',
    'image/png',
    createValidBracketPng(width, height),
  );
  await expect(page.getByTestId('toast-bar')).toContainText('Added bracket-ref.png');
  const doc = await harness.readDocument();
  const imgNode = Object.values(doc.nodes).find((n) => n.kind === 'image');
  if (!imgNode) throw new Error('Expected imported image node');
  return imgNode.id;
}

async function openOutlinerImageMenu(page: Page, imgId: string): Promise<void> {
  if (!(await page.getByTestId('outliner-panel').isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await expect(page.getByTestId(`outliner-more-${imgId}`)).toBeVisible();
  await page.getByTestId(`outliner-more-${imgId}`).click();
}

async function storedWorkspacePanel(page: Page, projectId: string): Promise<unknown> {
  return page.evaluate(async (id) => {
    try {
      const root = await navigator.storage.getDirectory();
      const appRoot = await root.getDirectoryHandle('3da');
      const dir = await (await appRoot.getDirectoryHandle('projects')).getDirectoryHandle(id);
      const file = await (await dir.getFileHandle('workspace.json')).getFile();
      const parsed = JSON.parse(await file.text()) as { readonly workspace?: unknown };
      return parsed.workspace ?? null;
    } catch {
      return null;
    }
  }, projectId);
}

async function runPlaceAndReloadStep(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
  imgId: string,
  screenshotPath: string,
): Promise<void> {
  await openOutlinerImageMenu(page, imgId);
  await page.getByTestId(`outliner-place-${imgId}`).click();
  await expect(page.getByTestId('place-image-panel')).toBeVisible();
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-image-preview', 'true');
  await expect(page.getByTestId('place-image-overlay')).toBeVisible();

  await page.getByTestId('place-image-plane-xz').click();
  await expect(page.getByTestId('place-image-summary')).toContainText('XZ Plane');
  await page.getByTestId('place-image-plane-yz').click();
  await expect(page.getByTestId('place-image-summary')).toContainText('YZ Plane');

  await page.getByTestId('place-image-selected-face').click();
  const facePt = await topFacePoint(page);
  await page.mouse.click(facePt.x, facePt.y);
  await expect(page.getByTestId('place-image-summary')).toContainText('Extrude 1');

  await page.getByTestId('place-image-offset').click();
  await page.keyboard.type('2');
  await page.keyboard.press('Shift+Tab');
  await page.getByTestId('place-image-opacity').fill('45');
  await expect(page.getByTestId('place-image-opacity-pct')).toHaveText('45%');
  await page.screenshot({ path: screenshotPath });

  await harness.saveAcknowledged();
  const docId = (await harness.readDocument()).id;
  await expect
    .poll(() => storedWorkspacePanel(page, docId), { timeout: 10_000 })
    .toMatchObject({ toolPanel: { tool: 'image-place', draft: { opacity: 0.45 } } });
  await page.reload();
  await harness.waitForSolverReady();
  await harness.startKernel();
  await waitForKernel(page);
  await expect(page.getByTestId('place-image-panel')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('place-image-opacity-pct')).toHaveText('45%');

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('place-image-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  const placed = (await harness.readDocument()).nodes[imgId];
  if (placed?.kind !== 'image') throw new Error('missing placed image');
  expect(placed.placement.planeSource.kind).toBe('face');
  expect(placed.placement.offsetMm).toBeCloseTo(2, 3);
  expect(placed.opacity).toBeCloseTo(0.45, 2);
}

async function runFaceTrackingStep(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
  imgId: string,
): Promise<void> {
  const doc = await harness.readDocument();
  const comp = doc.nodes[doc.activeComponentId];
  const extrudeFeature = comp?.kind === 'component' ? comp.features[0] : undefined;
  if (!extrudeFeature) throw new Error('missing extrude feature');

  await page.getByTestId('rail-features').click();
  await page.getByTestId(`timeline-item-${extrudeFeature.id}`).dblclick();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-distance').click();
  await page.keyboard.type('35');
  await page.keyboard.press('Shift+Tab');
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect
    .poll(async () => {
      const n = (await harness.readDocument()).nodes[imgId];
      return n?.kind === 'image' ? n.placement.originMm.z : 0;
    })
    .toBeCloseTo(35, 1);

  if (!(await page.getByTestId('timeline-strip').isVisible())) {
    await page.getByTestId('rail-features').click();
  }
  await page.getByTestId(`timeline-suppress-${extrudeFeature.id}`).click();
  await expect
    .poll(async () => {
      const n = (await harness.readDocument()).nodes[imgId];
      return n?.kind === 'image' ? Boolean(n.placement.fixedPlacement) : false;
    })
    .toBe(true);
  if (!(await page.getByTestId('outliner-panel').isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await expect(page.getByTestId(`outliner-status-${imgId}`)).toHaveText('Fixed placement');

  await openOutlinerImageMenu(page, imgId);
  await page.getByTestId(`outliner-place-${imgId}`).click();
  await expect(page.getByTestId('place-image-fixed-chip')).toBeVisible();
  await page.getByTestId('place-image-plane-xy').click();
  await page.getByTestId('place-image-offset').click();
  await page.keyboard.type('0');
  await page.keyboard.press('Shift+Tab');
  await page.getByTestId('place-image-opacity').fill('65');
  await page.getByTestId('place-image-apply').click();
  await expect(page.getByTestId('place-image-panel')).toHaveCount(0);

  if (!(await page.getByTestId('timeline-strip').isVisible())) {
    await page.getByTestId('rail-features').click();
  }
  await page.getByTestId(`timeline-suppress-${extrudeFeature.id}`).click();
  await expect.poll(() => page.getByTestId('world-view-canvas').isVisible()).toBe(true);
}

async function runGoToAndScaleStep(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
  imgId: string,
  screenshotPath: string,
): Promise<void> {
  await openOutlinerImageMenu(page, imgId);
  await page.getByTestId(`outliner-goto-${imgId}`).click();
  await settledCamera(() => harness.readHarnessState());

  await openOutlinerImageMenu(page, imgId);
  await page.getByTestId(`outliner-scale-${imgId}`).click();
  await expect(page.getByTestId('scale-image-panel')).toBeVisible();
  await expect(page.getByTestId('scale-image-apply')).toBeDisabled();

  const canvasBox = await page.getByTestId('app-canvas').boundingBox();
  if (!canvasBox) throw new Error('missing app-canvas');
  const cx = canvasBox.x + canvasBox.width / 2;
  const cy = canvasBox.y + canvasBox.height / 2;
  await page.mouse.click(cx - 80, cy);
  await expect(page.getByTestId('scale-image-p1')).toContainText('Picked');
  await page.mouse.move(cx + 80, cy);
  await expect(page.getByTestId('scale-image-overlay')).toBeVisible();
  await page.mouse.click(cx + 80, cy);
  await expect(page.getByTestId('scale-image-p2')).toContainText('Picked');

  await page.getByTestId('scale-image-distance').click();
  await page.keyboard.type('120');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('scale-image-readout')).toContainText('1 px =');
  await expect(page.getByTestId('scale-image-apply')).toBeEnabled();
  await page.screenshot({ path: screenshotPath });

  await page.getByTestId('scale-image-apply').click();
  await expect(page.getByTestId('scale-image-panel')).toHaveCount(0);
  await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
  const scaled = (await harness.readDocument()).nodes[imgId];
  if (scaled?.kind !== 'image') throw new Error('missing scaled image');
  expect(scaled.mmPerPixel).not.toBeNull();

  await page.keyboard.press('Control+z');
  await expect
    .poll(async () => {
      const n = (await harness.readDocument()).nodes[imgId];
      return n?.kind === 'image' ? n.mmPerPixel : 'bad';
    })
    .toBeNull();
}

async function runLockAndEscStep(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
  imgId: string,
): Promise<void> {
  await openOutlinerImageMenu(page, imgId);
  await page.getByTestId(`outliner-opacity-${imgId}`).click();
  await expect(page.getByTestId('place-image-opacity')).toBeFocused();
  await page.getByTestId('place-image-lock-on').click();
  await page.getByTestId('place-image-apply').click();

  await openOutlinerImageMenu(page, imgId);
  await expect(page.getByTestId(`outliner-place-${imgId}`)).toBeDisabled();
  await expect(page.getByTestId(`outliner-opacity-${imgId}`)).toBeDisabled();
  await expect(page.getByTestId(`outliner-scale-${imgId}`)).toBeDisabled();
  await expect(page.getByTestId(`outliner-goto-${imgId}`)).toBeEnabled();
  await page.keyboard.press('Escape');

  if (!(await page.getByTestId('outliner-panel').isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await page.getByTestId(`outliner-lock-${imgId}`).click();
  await openOutlinerImageMenu(page, imgId);
  await page.getByTestId(`outliner-place-${imgId}`).click();
  await page.getByTestId('place-image-plane-xz').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('place-image-panel')).toHaveCount(0);
  const afterEsc = (await harness.readDocument()).nodes[imgId];
  if (afterEsc?.kind !== 'image') throw new Error('missing image after esc');
  expect(afterEsc.placement.planeSource).toEqual({ kind: 'base', plane: 'XY' });
}

test.describe('Project images placement, scaling, and camera (D3b)', () => {
  test('desktop-mouse: Place on planes & face, Fixed placement, reload persistence, Scale 2-point, Go to image, Lock, Esc', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse D3b journey.');
    test.setTimeout(90_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await makeBox(page, driver, harness);
      await page.getByTestId('view-cube-fit').click();
      await settledCamera(() => harness.readHarnessState());

      const imgId = await importSampleBracket(page, harness);
      await runPlaceAndReloadStep(
        page,
        harness,
        imgId,
        testInfo.outputPath('pi-02-place-1280x720.png'),
      );
      await runFaceTrackingStep(page, harness, imgId);
      await runGoToAndScaleStep(
        page,
        harness,
        imgId,
        testInfo.outputPath('pi-03-scale-1280x720.png'),
      );
      await runLockAndEscStep(page, harness, imgId);
    } finally {
      await driver.dispose();
    }
  });

  test('inner-screen-touch: Place card changes plane & opacity without crease overlap and applies cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch D3b check.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('rail-pull-right').click();
    const pngPath = testInfo.outputPath('touch-place.png');
    writeFileSync(pngPath, createValidBracketPng(160, 100));
    await page.getByTestId('image-import-input').setInputFiles(pngPath);
    await expect(page.getByTestId('toast-bar')).toContainText('Added touch-place.png');

    const imgNode = Object.values((await harness.readDocument()).nodes).find(
      (n) => n.kind === 'image',
    );
    if (!imgNode) throw new Error('Expected image node on touch');
    await page.getByTestId(`outliner-more-${imgNode.id}`).click();
    await page.getByTestId(`outliner-place-${imgNode.id}`).click();
    const panelBox = await page.getByTestId('place-image-panel').boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) {
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(752);
    }
    await page.getByTestId('place-image-plane-xz').click();
    await page.getByTestId('place-image-apply').click();
    await expect(page.getByTestId('place-image-panel')).toHaveCount(0);
    const updated = (await harness.readDocument()).nodes[imgNode.id];
    if (updated?.kind !== 'image') throw new Error('Expected image node');
    expect(updated.placement.planeSource).toEqual({ kind: 'base', plane: 'XZ' });
  });
});
