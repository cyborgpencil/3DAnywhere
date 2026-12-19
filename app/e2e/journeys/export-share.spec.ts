import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  setExtrudeDepth,
  type InputKind,
} from '../drivers';
import {
  drawCenteredRect,
  resetSketchScene,
  switchToPartAndWaitKernel,
} from '../frame-check/scenarios/scenarioHelpers';
import { pickSelectModeIfShown } from '../drivers/selectOptions';

type ShareMode = 'share' | 'chromium-allowlist' | 'abort' | 'unsupported' | 'permission-denied';

type RecordedShareCall = {
  readonly mode: ShareMode;
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly hasUrl: boolean;
  readonly textSnippet: string;
  readonly stlZSpan: number | null;
  readonly hasZipHeader: boolean;
  readonly glbMagicOk: boolean;
};

type ShareMockState = {
  mode: ShareMode;
  readonly calls: RecordedShareCall[];
};

const KERNEL_WAIT_MS = 480_000;
const FOLD_CREASE_X = 376;
const FOLD_GAP_PX = 8;

async function installShareMock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const parseBinaryStlZSpan = (buf: ArrayBuffer): number | null => {
      if (buf.byteLength < 84) return null;
      const view = new DataView(buf);
      const triCount = view.getUint32(80, true);
      if (84 + triCount * 50 > buf.byteLength || triCount === 0) return null;
      let minZ = Number.POSITIVE_INFINITY;
      let maxZ = Number.NEGATIVE_INFINITY;
      for (let t = 0; t < triCount; t += 1) {
        const base = 84 + t * 50;
        for (let v = 0; v < 3; v += 1) {
          const z = view.getFloat32(base + 12 + v * 12 + 8, true);
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }
      return maxZ - minZ;
    };

    const state: ShareMockState = { mode: 'share', calls: [] };
    Object.defineProperty(window, '__shareMock', { value: state, writable: true });

    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data?: ShareData): boolean => {
        if (state.mode === 'unsupported') return false;
        const files = data?.files;
        if (!Array.isArray(files) || files.length === 0) return false;
        if (state.mode === 'chromium-allowlist') {
          const allowed: Record<string, string> = {
            '.txt': 'text/plain',
            '.text': 'text/plain',
            '.csv': 'text/csv',
            '.pdf': 'application/pdf',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
          };
          return files.every((f) => {
            const lower = f.name.toLowerCase();
            const dot = lower.lastIndexOf('.');
            return dot >= 0 && allowed[lower.slice(dot)] === f.type;
          });
        }
        return true;
      },
    });

    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data?: ShareData): Promise<void> => {
        const file = data?.files?.[0];
        if (!file) throw new TypeError('Expected a File in share payload');
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const lower = file.name.toLowerCase();
        const isStl = lower.endsWith('.stl') || lower.endsWith('.stl.txt');
        const isText =
          file.type.includes('svg') ||
          file.type.includes('step') ||
          file.type.includes('obj') ||
          lower.endsWith('.step.txt') ||
          lower.endsWith('.obj.txt');
        const textSnippet = isText ? new TextDecoder().decode(buf.slice(0, 512)) : '';
        const hasZipHeader =
          bytes.byteLength >= 4 &&
          bytes[0] === 0x50 &&
          bytes[1] === 0x4b &&
          bytes[2] === 0x03 &&
          bytes[3] === 0x04;
        const glbMagicOk =
          bytes.byteLength >= 4 && new DataView(buf).getUint32(0, true) === 0x46546c67;
        state.calls.push({
          mode: state.mode,
          name: file.name,
          type: file.type,
          size: file.size,
          hasUrl: Boolean(data.url),
          textSnippet,
          stlZSpan: isStl ? parseBinaryStlZSpan(buf) : null,
          hasZipHeader,
          glbMagicOk,
        });
        if (state.mode === 'abort') {
          throw new DOMException('Share canceled', 'AbortError');
        }
        if (state.mode === 'permission-denied') {
          throw new DOMException('Permission denied', 'NotAllowedError');
        }
      },
    });
  });
}

async function readShareCalls(page: Page): Promise<readonly RecordedShareCall[]> {
  return page.evaluate(() => {
    const mock = (window as { __shareMock?: ShareMockState }).__shareMock;
    return mock?.calls ?? [];
  });
}

async function setShareMode(page: Page, mode: ShareMode): Promise<void> {
  await page.evaluate((nextMode) => {
    const mock = (window as { __shareMock?: ShareMockState }).__shareMock;
    if (mock) mock.mode = nextMode;
  }, mode);
}

async function ensureFilesOpen(page: Page): Promise<void> {
  const menu = page.getByTestId('files-menu');
  if (!(await menu.isVisible())) {
    await page.getByTestId('bottom-files').click();
    await expect(menu).toBeVisible();
  }
}

async function closeFilesIfOpen(page: Page): Promise<void> {
  const menu = page.getByTestId('files-menu');
  if (await menu.isVisible()) {
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  }
}

async function assertClearsFoldAndTouchHeight(locator: Locator, minHeight = 43): Promise<void> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Missing bounding box on inner screen');
  const clearsFold =
    box.x >= FOLD_CREASE_X + FOLD_GAP_PX || box.x + box.width <= FOLD_CREASE_X - FOLD_GAP_PX;
  expect(clearsFold).toBe(true);
  expect(box.height).toBeGreaterThanOrEqual(minHeight);
}

async function verifySketchSvgShareFlows(page: Page, isInner: boolean): Promise<void> {
  await ensureFilesOpen(page);
  const svgShareBtn = page.getByTestId('files-share-svg');
  await svgShareBtn.scrollIntoViewIfNeeded();
  if (isInner) {
    await assertClearsFoldAndTouchHeight(page.getByTestId('files-menu'));
    await assertClearsFoldAndTouchHeight(svgShareBtn);
  }
  await svgShareBtn.click();
  await expect.poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 }).toBe(1);
  const quickSvg = (await readShareCalls(page))[0];
  expect(quickSvg?.name).toMatch(/\.svg$/);
  expect(quickSvg?.type).toBe('image/svg+xml');
  expect(quickSvg?.textSnippet).toContain('<svg');
  await expect(page.getByTestId('toast-bar')).toContainText('.svg');

  await closeFilesIfOpen(page);
  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-menu')).toBeVisible();
  await page.getByTestId('settings-export-svg').click();
  const svgDialog = page.getByTestId('svg-export-dialog');
  await expect(svgDialog).toBeVisible();
  const dlgShareBtn = page.getByTestId('svg-export-share');
  await expect(dlgShareBtn).toHaveText('Share…');
  if (isInner) {
    await assertClearsFoldAndTouchHeight(svgDialog, 44);
    await assertClearsFoldAndTouchHeight(dlgShareBtn);
  }
  await dlgShareBtn.click();
  await expect(svgDialog).toHaveCount(0);
  await expect.poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 }).toBe(2);
  const dialogSvg = (await readShareCalls(page))[1];
  expect(dialogSvg?.type).toBe('image/svg+xml');
  expect(dialogSvg?.textSnippet).toContain('<svg');
  await expect(page.getByTestId('toast-bar')).toContainText('Shared ');

  // Settings > Export sketch as SVG > Share… routes directly to native file share (never share-sheet-dialog).
  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-menu')).toBeVisible();
  const settingsSvgShare = page.getByTestId('settings-share-svg');
  await settingsSvgShare.scrollIntoViewIfNeeded();
  await settingsSvgShare.click();
  await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
  await expect.poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 }).toBe(3);
  const settingsSvgCall = (await readShareCalls(page))[2];
  expect(settingsSvgCall?.name).toMatch(/\.svg$/);
  expect(settingsSvgCall?.type).toBe('image/svg+xml');
  expect(settingsSvgCall?.hasUrl).toBe(false);
  expect(settingsSvgCall?.textSnippet).toContain('<svg');
  await expect(page.getByTestId('toast-bar')).toContainText('.svg');
}

test.describe('export Share… across all formats', () => {
  test.setTimeout(KERNEL_WAIT_MS + 60_000);

  test('shares SVG, .3da, STL (with Lay flat parity), 3MF, STEP, silent AbortError, and download fallback', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    await installShareMock(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);

    try {
      await resetSketchScene(harness);
      await drawCenteredRect(page, driver);

      await verifySketchSvgShareFlows(page, isInner);

      // Build a tall 60 x 40 x 100 mm solid so Lay flat changes Z extent from 100 mm down to 40 mm.
      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 100, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
          timeout: 60_000,
        })
        .toBe(true);

      // Consolidated split Export + Share rows in Files menu (no duplicate standalone Share .3da).
      await ensureFilesOpen(page);
      for (const key of ['3da', 'stl', '3mf', 'step'] as const) {
        await expect(page.getByTestId(`files-export-${key}`)).toBeVisible();
        const shareBtn = page.getByTestId(`files-share-${key}`);
        await expect(shareBtn).toBeVisible();
        await expect(shareBtn).toHaveText('Share…');
      }
      await expect(page.getByTestId('files-share-3da')).toHaveCount(1);
      await expect(page.getByTestId('files-menu')).not.toContainText('Share .3da');
      if (isInner) {
        await assertClearsFoldAndTouchHeight(page.getByTestId('files-share-3da'));
        await assertClearsFoldAndTouchHeight(page.getByTestId('files-share-stl'));
      }

      // .3da archive Share.
      await page.getByTestId('files-share-3da').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(4);
      const call3da = (await readShareCalls(page)).at(-1);
      expect(call3da?.name).toMatch(/\.3da$/);
      expect(call3da?.type).toBe('application/zip');
      expect(call3da?.size ?? 0).toBeGreaterThan(0);
      await expect(page.getByTestId('toast-bar')).toContainText('Shared ');

      // STL Share with Lay flat default ON (60x40x100 -> 40 mm Z extent).
      await ensureFilesOpen(page);
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await page.getByTestId('files-share-stl').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(5);
      const callStlFlat = (await readShareCalls(page)).at(-1);
      expect(callStlFlat?.type).toBe('model/stl');
      expect(callStlFlat?.stlZSpan ?? 999).toBeLessThanOrEqual(45);
      await expect(page.getByTestId('toast-bar')).toContainText('(laid flat)');

      // Toggle Lay flat OFF and confirm STL Share keeps 100 mm upright Z extent.
      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'false',
      );
      await page.getByTestId('files-share-stl').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(6);
      const callStlUpright = (await readShareCalls(page)).at(-1);
      expect(callStlUpright?.stlZSpan ?? 0).toBeGreaterThanOrEqual(95);
      await expect(page.getByTestId('toast-bar')).not.toContainText('(laid flat)');

      // Restore Lay flat ON, then share 3MF & STEP.
      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
      await page.getByTestId('files-share-3mf').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(7);
      const call3mf = (await readShareCalls(page)).at(-1);
      expect(call3mf?.name).toMatch(/\.3mf$/);
      expect(call3mf?.type).toBe('model/3mf');
      await expect(page.getByTestId('toast-bar')).toContainText('(laid flat)');

      await ensureFilesOpen(page);
      await page.getByTestId('files-share-step').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 20_000 })
        .toBe(8);
      const callStep = (await readShareCalls(page)).at(-1);
      expect(callStep?.name).toMatch(/\.step$/);
      expect(callStep?.type).toBe('model/step');
      expect(callStep?.textSnippet).toContain('ISO-10303-21');
      await expect(page.getByTestId('toast-bar')).toContainText('.step');

      await closeFilesIfOpen(page);

      // Silent cancel (AbortError) in Settings menu export Share calls native share directly (never opens share-sheet-dialog).
      const prevToast = (await page.getByTestId('toast-bar').textContent()) ?? '';
      await setShareMode(page, 'abort');
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await expect(page.getByTestId('settings-share-hint')).toBeVisible();
      await page.getByTestId('settings-share-3da').click();
      await expect(page.getByTestId('settings-menu')).toHaveCount(0);
      await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(9);
      if (await page.getByTestId('toast-bar').isVisible()) {
        expect(await page.getByTestId('toast-bar').textContent()).toBe(prevToast);
      }

      // Unsupported browser disables Settings > Export > Share buttons with note while keeping Settings > Share link sheet active.
      await setShareMode(page, 'unsupported');
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-share-unsupported-note')).toBeVisible();
      await page.getByTestId('settings-share-stl').scrollIntoViewIfNeeded();
      await expect(page.getByTestId('settings-share-stl')).toBeDisabled();
      await expect(page.getByTestId('settings-export-stl')).toBeEnabled();
      await page.keyboard.press('Escape');

      // Permission denied (NotAllowedError) from Settings > Export > Share falls back cleanly to download.
      await setShareMode(page, 'permission-denied');
      await page.getByTestId('rail-settings').click();
      await page.getByTestId('settings-share-stl').scrollIntoViewIfNeeded();
      const deniedDownloadPromise = page.waitForEvent('download');
      await page.getByTestId('settings-share-stl').click();
      await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
      const deniedDownload = await deniedDownloadPromise;
      expect(deniedDownload.suggestedFilename()).toMatch(/\.stl$/);
      await expect(page.getByTestId('toast-bar')).toContainText('Share unsupported — downloaded');
      await expect(page.getByTestId('toast-bar')).not.toContainText(/permission denied/i);

      // Every Settings > Export > Share button routes to native file share with .txt fallback under Chromium allowlist.
      await setShareMode(page, 'chromium-allowlist');
      const settingsStart = (await readShareCalls(page)).length;
      const settingsFormats: readonly ('3da' | 'stl' | '3mf' | 'step' | 'obj' | 'glb')[] = [
        '3da',
        'stl',
        '3mf',
        'step',
        'obj',
        'glb',
      ];
      for (let i = 0; i < settingsFormats.length; i += 1) {
        const key = settingsFormats[i];
        if (!key) continue;
        await page.getByTestId('rail-settings').click();
        await expect(page.getByTestId('settings-menu')).toBeVisible();
        const btn = page.getByTestId(`settings-share-${key}`);
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
        await expect
          .poll(async () => (await readShareCalls(page)).length, { timeout: 20_000 })
          .toBe(settingsStart + i + 1);
        const call = (await readShareCalls(page)).at(-1);
        expect(call?.hasUrl).toBe(false);
        expect(call?.name.toLowerCase()).not.toMatch(/\.zip$/);
        expect(call?.name).toMatch(new RegExp(`\\.${key}\\.txt$`));
        expect(call?.type).toBe('text/plain');
        await expect(page.getByTestId('toast-bar')).toContainText('as .txt');
      }

      const shotDir = process.env.EXPORT_SHARE_SHOT_DIR;
      if (shotDir) {
        const fs = await import('node:fs/promises');
        const path = await import('node:path');
        await fs.mkdir(shotDir, { recursive: true });
        await page.screenshot({
          path: path.join(shotDir, isInner ? 'app-02-inner.png' : 'app-01-desktop.png'),
        });
      }
    } finally {
      await driver.dispose();
    }
  });

  test('gates Preserve assembly layout behind preservePrintAssembly and keeps multi-body relative STL offsets when ON', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');
    test.setTimeout(540_000);

    await installShareMock(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: false });
      await ensureFilesOpen(page);
      await expect(page.getByTestId('files-export-lay-flat')).toBeVisible();
      await expect(page.getByTestId('files-export-preserve-assembly')).toHaveCount(0);

      // Reload with flag-preservePrintAssembly=1 and create a 100 mm tall extruded box.
      await page.goto('/?3da-test=1&flag-preservePrintAssembly=1');
      await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
      const driver = await createInputDriver(page, testInfo);
      try {
        await resetSketchScene(harness);
        await drawCenteredRect(page, driver);
        await switchToPartAndWaitKernel(page, harness);
        await page.getByTestId('rail-part-extrude').click();
        await setExtrudeDepth(page, 100, driver.kind);
        await page.getByTestId('extrude-apply').click();
        await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
        await expect
          .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
            timeout: 60_000,
          })
          .toBe(true);

        await ensureFilesOpen(page);
        const preserveBtn = page.getByTestId('files-export-preserve-assembly');
        await expect(preserveBtn).toBeVisible();
        await expect(preserveBtn).toHaveAttribute('aria-checked', 'false');

        if (isInner) {
          await assertClearsFoldAndTouchHeight(preserveBtn);
        }

        // Turn Preserve assembly ON -> rigid Z=0 grounding keeps modeled 100 mm upright height.
        await preserveBtn.click();
        await expect(preserveBtn).toHaveAttribute('aria-checked', 'true');
        await page.getByTestId('files-share-stl').click();
        await expect
          .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
          .toBe(1);
        expect((await readShareCalls(page)).at(-1)?.stlZSpan ?? 0).toBeGreaterThanOrEqual(95);

        // Turning Lay flat OFF hides the Preserve assembly toggle until Lay flat returns.
        await ensureFilesOpen(page);
        await page.getByTestId('files-export-lay-flat').click();
        await expect(preserveBtn).toHaveCount(0);
        await page.getByTestId('files-export-lay-flat').click();
        await expect(preserveBtn).toBeVisible();
      } finally {
        await driver.dispose();
      }
    } finally {
      // No outer driver allocated before flag reload.
    }
  });

  test('gates Printability check behind printabilityCheck and highlights overhangs + bed contact when ON', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');
    test.setTimeout(540_000);

    await installShareMock(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);

    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await ensureFilesOpen(page);
    await expect(page.getByTestId('files-export-printability')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-printability-overlay',
      'off',
    );

    // Reload with flag-printabilityCheck=1 and build a stepped overhanging T-solid.
    await page.goto('/?3da-test=1&flag-printabilityCheck=1');
    await page.getByTestId('test-harness-state').waitFor({ state: 'attached', timeout: 30_000 });
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetSketchScene(harness);
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -28, dy: 20 });
      await driver.tap({ dx: 28, dy: -20 });
      await page.getByTestId('tool-popup-apply').click();

      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 10, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
          timeout: 60_000,
        })
        .toBe(true);

      // Select top face of base pedestal, sketch a wider overhanging plate, and extrude New body at Z=10.
      await pickSelectModeIfShown(page, 'face');
      await driver.tap({ dx: 0, dy: -16 });
      await page.keyboard.press('s');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -70, dy: 45 });
      await driver.tap({ dx: 70, dy: -45 });
      await page.getByTestId('tool-popup-apply').click();

      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-op-new').click();
      await setExtrudeDepth(page, 8, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBeGreaterThanOrEqual(2);

      await ensureFilesOpen(page);
      const printBtn = page.getByTestId('files-export-printability');
      await expect(printBtn).toBeVisible();
      await expect(printBtn).toHaveAttribute('aria-checked', 'false');
      if (isInner) {
        await assertClearsFoldAndTouchHeight(printBtn);
      }

      await printBtn.click();
      await expect(printBtn).toHaveAttribute('aria-checked', 'true');
      const summaryBox = page.getByTestId('files-printability-summary');
      await expect(summaryBox).toBeVisible();
      if (isInner) {
        await assertClearsFoldAndTouchHeight(summaryBox, 40);
      }
      await expect(page.getByTestId('files-printability-overhang')).toContainText('mm²');
      await expect(page.getByTestId('files-printability-thin')).toContainText('Thin walls');
      await expect(page.getByTestId('files-printability-bed')).toContainText('mm²');
      await expect
        .poll(async () =>
          page.getByTestId('world-view-canvas').getAttribute('data-printability-overlay'),
        )
        .toMatch(/overhangs=[1-9]\d*;thin=\d+;bed=[1-9]\d*/);

      await printBtn.click();
      await expect(printBtn).toHaveAttribute('aria-checked', 'false');
      await expect(summaryBox).toHaveCount(0);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-printability-overlay',
        'off',
      );
    } finally {
      await driver.dispose();
    }
  });

  test('lays an L-bracket with an offset underside disc flat onto its 40 mm side in STL export', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');
    test.setTimeout(KERNEL_WAIT_MS + 90_000);

    await installShareMock(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    const fillPopupField = async (key: string, value: number, inputKind: InputKind) => {
      const field = page.getByTestId(`popup-field-${key}`);
      if (inputKind === 'touch') {
        await field.tap();
      } else {
        await field.click();
      }
      await enterNumericValue(page, inputKind, value, inputKind === 'mouse' ? 'none' : 'done');
    };

    try {
      await resetSketchScene(harness);

      // Base leg (60 x 40 x 5 mm) on XY.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await fillPopupField('startX', 0, driver.kind);
      await fillPopupField('startY', 0, driver.kind);
      await fillPopupField('width', 60, driver.kind);
      await fillPopupField('height', 40, driver.kind);
      await page.getByTestId('tool-popup-apply').click();

      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 5, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);

      // Upright leg (5 x 40 x 50 mm) on XY, joined to base leg.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await page.getByTestId('rail-tool-sketch.rect').click();
      await fillPopupField('startX', 0, driver.kind);
      await fillPopupField('startY', 0, driver.kind);
      await fillPopupField('width', 5, driver.kind);
      await fillPopupField('height', 40, driver.kind);
      await page.getByTestId('tool-popup-apply').click();

      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-op-add').click();
      await setExtrudeDepth(page, 50, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(
          async () => (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm.max.z ?? 0,
          {
            timeout: 60_000,
          },
        )
        .toBeGreaterThanOrEqual(48);

      // Underside cylindrical boss (dia 30 mm at X=41, Y=25, tangent to Y=40, depth -8..0 mm), joined.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await page.getByTestId('rail-tool-sketch.circle').click();
      await fillPopupField('diameter', 30, driver.kind);
      await fillPopupField('centerX', 41, driver.kind);
      await fillPopupField('centerY', 25, driver.kind);
      await page.getByTestId('tool-popup-apply').click();

      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await page.getByTestId('extrude-op-add').click();
      await page.getByTestId('extrude-direction-flip').click();
      await setExtrudeDepth(page, 8, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
          timeout: 60_000,
        })
        .toBe(1);
      const discMinZ =
        (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm.min.z ?? 0;
      if (discMinZ > -5) {
        await page.keyboard.press('Control+z');
        await page.getByTestId('rail-part-extrude').click();
        await page.getByTestId('extrude-op-add').click();
        await setExtrudeDepth(page, 8, driver.kind);
        await page.getByTestId('extrude-apply').click();
        await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      }
      await expect
        .poll(
          async () => (await harness.readHarnessState()).model?.shapes[0]?.boundingBoxMm.min.z ?? 0,
          {
            timeout: 60_000,
          },
        )
        .toBeLessThanOrEqual(-7);

      // Lay flat ON: lies on Y=40 side (40 mm Z extent, not standing 58-60 mm tall).
      await ensureFilesOpen(page);
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await page.getByTestId('files-share-stl').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(1);
      const flatStl = (await readShareCalls(page)).at(-1);
      expect(flatStl?.stlZSpan ?? 999).toBeGreaterThanOrEqual(38);
      expect(flatStl?.stlZSpan ?? 999).toBeLessThanOrEqual(42);
      await expect(page.getByTestId('toast-bar')).toContainText('(laid flat)');

      // Lay flat OFF: retains original ~58 mm upright height.
      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'false',
      );
      await page.getByTestId('files-share-stl').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(2);
      const uprightStl = (await readShareCalls(page)).at(-1);
      expect(uprightStl?.stlZSpan ?? 0).toBeGreaterThanOrEqual(56);

      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
    } finally {
      await driver.dispose();
    }
  });

  test('shares OBJ, GLB, G-code and wraps rejected raw CAD extensions as .txt under Chromium allowlist', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    await installShareMock(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);

    try {
      await resetSketchScene(harness);
      await drawCenteredRect(page, driver);

      // Machine G-code export Share (sketch-level) under Chromium allowlist.
      await setShareMode(page, 'chromium-allowlist');
      await ensureFilesOpen(page);
      await expect(page.getByTestId('files-share-hint')).toBeVisible();
      const machineBtn = page.getByTestId('files-export-machine');
      if (await machineBtn.isVisible()) {
        await machineBtn.click();
        await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
        const mShare = page.getByTestId('machine-export-share');
        if (await mShare.isVisible()) {
          await expect(mShare).toBeEnabled();
          await mShare.click();
          await expect
            .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
            .toBe(1);
          const mCall = (await readShareCalls(page)).at(-1);
          expect(mCall?.name).toMatch(/\.(gcode|nc|dxf|hpgl)\.txt$/i);
          expect(mCall?.type).toBe('text/plain');
          expect(mCall?.hasUrl).toBe(false);
        }
        await page.getByTestId('machine-export-cancel').click();
      } else {
        await closeFilesIfOpen(page);
      }

      // Build a solid for OBJ/GLB/STL export & .txt fallback checks.
      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 40, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
          timeout: 60_000,
        })
        .toBe(true);

      await setShareMode(page, 'share');
      const startCount = (await readShareCalls(page)).length;
      await ensureFilesOpen(page);
      await page.getByTestId('files-share-obj').scrollIntoViewIfNeeded();
      await page.getByTestId('files-share-obj').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(startCount + 1);
      const objCall = (await readShareCalls(page)).at(-1);
      expect(objCall?.name).toMatch(/\.obj$/);
      expect(objCall?.type).toBe('model/obj');
      expect(objCall?.textSnippet).toContain('v ');

      await ensureFilesOpen(page);
      await page.getByTestId('files-share-glb').scrollIntoViewIfNeeded();
      await page.getByTestId('files-share-glb').click();
      await expect
        .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
        .toBe(startCount + 2);
      const glbCall = (await readShareCalls(page)).at(-1);
      expect(glbCall?.name).toMatch(/\.glb$/);
      expect(glbCall?.type).toBe('model/gltf-binary');
      expect(glbCall?.glbMagicOk).toBe(true);

      // Android Chrome strict allowlist: reject .zip and raw CAD extensions, accept text/plain only.
      await setShareMode(page, 'chromium-allowlist');
      for (const [idx, fmt] of (['stl', 'obj', 'glb'] as const).entries()) {
        await ensureFilesOpen(page);
        const btn = page.getByTestId(`files-share-${fmt}`);
        await btn.scrollIntoViewIfNeeded();
        if (isInner) {
          await assertClearsFoldAndTouchHeight(btn);
        }
        await btn.click();
        await expect
          .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
          .toBe(startCount + 3 + idx);
        const wrapped = (await readShareCalls(page)).at(-1);
        expect(wrapped?.name).toMatch(new RegExp(`\\.${fmt}\\.txt$`));
        expect(wrapped?.name.toLowerCase()).not.toMatch(/\.zip$/);
        expect(wrapped?.type).toBe('text/plain');
        expect(wrapped?.hasUrl).toBe(false);
        await expect(page.getByTestId('toast-bar')).toContainText('as .txt');
      }
    } finally {
      await driver.dispose();
    }
  });

  test('disables Export Share with note when file Share is unsupported while keeping Download and Settings Share sheet active', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    });
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);

    try {
      await resetSketchScene(harness);
      await drawCenteredRect(page, driver);

      // Export SVG dialog shows disabled Share… + note while Export stays enabled.
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await page.getByTestId('settings-export-svg').click();
      await expect(page.getByTestId('svg-export-dialog')).toBeVisible();
      await expect(page.getByTestId('svg-export-share')).toBeDisabled();
      await expect(page.getByTestId('svg-export-share-note')).toBeVisible();
      await expect(page.getByTestId('svg-export-apply')).toBeEnabled();
      await page.getByTestId('svg-export-cancel').click();

      // Settings › Share… link sheet remains separate and unchanged (More hidden).
      await page.getByTestId('rail-settings').click();
      await page.getByTestId('settings-share').click();
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      await expect(page.getByTestId('share-sheet-more')).toHaveCount(0);
      await page.getByTestId('share-sheet-close').click();

      // Build a solid and verify Files menu shows unsupported note, disabled Share…, active Download.
      await switchToPartAndWaitKernel(page, harness);
      await page.getByTestId('rail-part-extrude').click();
      await setExtrudeDepth(page, 25, driver.kind);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => ((await harness.readHarnessState()).model?.shapes.length ?? 0) > 0, {
          timeout: 60_000,
        })
        .toBe(true);

      await ensureFilesOpen(page);
      const note = page.getByTestId('files-share-unsupported-note');
      await expect(note).toBeVisible();
      if (isInner) {
        await assertClearsFoldAndTouchHeight(page.getByTestId('files-menu'));
      }
      for (const fmt of ['3da', 'stl', '3mf', 'step', 'obj', 'glb'] as const) {
        const shareBtn = page.getByTestId(`files-share-${fmt}`);
        await shareBtn.scrollIntoViewIfNeeded();
        await expect(shareBtn).toBeDisabled();
        await expect(page.getByTestId(`files-export-${fmt}`)).toBeEnabled();
      }
      const dlPromise = page.waitForEvent('download');
      await page.getByTestId('files-export-stl').click();
      const dl = await dlPromise;
      expect(dl.suggestedFilename()).toMatch(/\.stl$/);
    } finally {
      await driver.dispose();
    }
  });
});
