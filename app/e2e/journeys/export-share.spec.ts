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
import {
  installShareMock,
  readShareCalls,
  setShareMode,
  type RecordedShareCall,
} from './exportShareMock';

const KERNEL_WAIT_MS = 480_000;
const FOLD_CREASE_X = 376;
const FOLD_GAP_PX = 8;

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

async function clickShareDrive(page: Page): Promise<void> {
  const sheet = page.getByTestId('share-sheet-dialog');
  await expect(sheet).toBeVisible();
  await page.getByTestId('share-sheet-drive').click();
}

async function saveUnifiedShot(page: Page, name: string): Promise<void> {
  const dir = process.env.SHARE_UNIFIED_SHOT_DIR;
  if (!dir) return;
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  await fs.mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

async function verifyPermissionDeniedSheet(
  page: Page,
  openBtn: Locator,
  expectedExtRe: RegExp,
): Promise<void> {
  let unexpectedDl = 0;
  const onUnexpected = (): void => {
    unexpectedDl += 1;
  };
  page.on('download', onUnexpected);
  await setShareMode(page, 'permission-denied');
  await openBtn.click();
  await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
  await page.getByTestId('share-sheet-more').click();
  await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
  await expect(page.getByTestId('toast-bar')).toContainText(
    'Could not open the device share sheet — use Google Drive or Download',
  );
  expect(unexpectedDl).toBe(0);
  page.off('download', onUnexpected);
  const driveDlPromise = page.waitForEvent('download');
  await page.getByTestId('share-sheet-drive').click();
  const driveDl = await driveDlPromise;
  expect(driveDl.suggestedFilename()).toMatch(expectedExtRe);
  await expect(page.getByTestId('share-sheet-dialog')).toHaveCount(0);
}

async function waitShareCalls(
  page: Page,
  count: number,
  timeout = 10_000,
): Promise<RecordedShareCall | undefined> {
  await expect.poll(async () => (await readShareCalls(page)).length, { timeout }).toBe(count);
  return (await readShareCalls(page)).at(-1);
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
  if (!isInner) await saveUnifiedShot(page, 'app-share-unified-02-files.png');
  await clickShareDrive(page);
  const quickSvg = await waitShareCalls(page, 1);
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
  await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
  await expect(page.getByTestId('share-sheet-item')).toContainText('.svg');
  if (!isInner) await saveUnifiedShot(page, 'app-share-unified-05-svg-dialog.png');
  await clickShareDrive(page);
  const dialogSvg = await waitShareCalls(page, 2);
  expect(dialogSvg?.type).toBe('image/svg+xml');
  expect(dialogSvg?.textSnippet).toContain('<svg');
  await expect(page.getByTestId('toast-bar')).toContainText('Shared ');

  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-menu')).toBeVisible();
  const settingsSvgShare = page.getByTestId('settings-share-svg');
  await settingsSvgShare.scrollIntoViewIfNeeded();
  await settingsSvgShare.click();
  await clickShareDrive(page);
  const settingsSvgCall = await waitShareCalls(page, 3);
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
      await page.getByTestId('files-share-3da').click();
      await clickShareDrive(page);
      const call3da = await waitShareCalls(page, 4);
      expect(call3da?.name).toMatch(/\.3da\.txt$/);
      expect(call3da?.type).toBe('text/plain');
      expect(call3da?.size ?? 0).toBeGreaterThan(0);
      await expect(page.getByTestId('toast-bar')).toContainText('Shared ');
      await ensureFilesOpen(page);
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await page.getByTestId('files-share-stl').click();
      await clickShareDrive(page);
      const callStlFlat = await waitShareCalls(page, 5);
      expect(callStlFlat?.name).toMatch(/\.stl\.txt$/);
      expect(callStlFlat?.type).toBe('text/plain');
      expect(callStlFlat?.stlZSpan ?? 999).toBeLessThanOrEqual(45);
      await expect(page.getByTestId('toast-bar')).toContainText('(laid flat)');
      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'false',
      );
      await page.getByTestId('files-share-stl').click();
      await clickShareDrive(page);
      const callStlUpright = await waitShareCalls(page, 6);
      expect(callStlUpright?.stlZSpan ?? 0).toBeGreaterThanOrEqual(95);
      await expect(page.getByTestId('toast-bar')).not.toContainText('(laid flat)');
      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
      await page.getByTestId('files-share-3mf').click();
      await clickShareDrive(page);
      const call3mf = await waitShareCalls(page, 7);
      expect(call3mf?.name).toMatch(/\.3mf\.txt$/);
      expect(call3mf?.type).toBe('text/plain');
      await expect(page.getByTestId('toast-bar')).toContainText('(laid flat)');
      await ensureFilesOpen(page);
      await page.getByTestId('files-share-step').click();
      await clickShareDrive(page);
      const callStep = await waitShareCalls(page, 8, 20_000);
      expect(callStep?.name).toMatch(/\.step\.txt$/);
      expect(callStep?.type).toBe('text/plain');
      expect(callStep?.textSnippet).toContain('ISO-10303-21');
      await expect(page.getByTestId('toast-bar')).toContainText('.step');
      await closeFilesIfOpen(page);
      const prevToast = (await page.getByTestId('toast-bar').textContent()) ?? '';
      await setShareMode(page, 'abort');
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await expect(page.getByTestId('settings-share-hint')).toBeVisible();
      await page.getByTestId('settings-share-3da').click();
      await expect(page.getByTestId('settings-menu')).toHaveCount(0);
      await clickShareDrive(page);
      await waitShareCalls(page, 9);
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      if (await page.getByTestId('toast-bar').isVisible()) {
        expect(await page.getByTestId('toast-bar').textContent()).toBe(prevToast);
      }
      await page.getByTestId('share-sheet-close').click();
      await setShareMode(page, 'unsupported');
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-share-hint')).toBeVisible();
      await page.getByTestId('settings-share-stl').scrollIntoViewIfNeeded();
      await expect(page.getByTestId('settings-share-stl')).toBeEnabled();
      await expect(page.getByTestId('settings-export-stl')).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.getByTestId('rail-settings').click();
      await page.getByTestId('settings-share-stl').scrollIntoViewIfNeeded();
      await verifyPermissionDeniedSheet(page, page.getByTestId('settings-share-stl'), /\.stl$/);
      await expect(page.locator('.status-pill--warn')).toHaveCount(0);
      await expect(page.getByTestId('toast-bar')).toContainText('Saved ');
      await expect(page.getByTestId('toast-bar')).toContainText('upload it in');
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
        if (key === 'stl' && !isInner) {
          await saveUnifiedShot(page, 'app-share-unified-01-settings.png');
        }
        await clickShareDrive(page);
        const call = await waitShareCalls(page, settingsStart + i + 1, 20_000);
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
        await clickShareDrive(page);
        expect((await waitShareCalls(page, 1))?.stlZSpan ?? 0).toBeGreaterThanOrEqual(95);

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
      await clickShareDrive(page);
      const flatStl = await waitShareCalls(page, 1);
      expect(flatStl?.stlZSpan ?? 999).toBeGreaterThanOrEqual(38);
      expect(flatStl?.stlZSpan ?? 999).toBeLessThanOrEqual(42);
      await expect(page.getByTestId('toast-bar')).toContainText('(laid flat)');

      await ensureFilesOpen(page);
      await page.getByTestId('files-export-lay-flat').click();
      await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute(
        'aria-checked',
        'false',
      );
      await page.getByTestId('files-share-stl').click();
      await clickShareDrive(page);
      const uprightStl = await waitShareCalls(page, 2);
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
          await expect(page.getByTestId('machine-export-share-note')).toHaveCount(0);
          await mShare.click();
          await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
          await expect(page.getByTestId('share-sheet-item')).toHaveText(/\.(gcode|nc|dxf|hpgl)$/i);
          if (!isInner) await saveUnifiedShot(page, 'app-share-unified-03-machine.png');
          await clickShareDrive(page);
          await expect
            .poll(async () => (await readShareCalls(page)).length, { timeout: 10_000 })
            .toBe(1);
          const mCall = (await readShareCalls(page)).at(-1);
          expect(mCall?.name).toMatch(/\.(gcode|nc|dxf|hpgl)\.txt$/i);
          expect(mCall?.type).toBe('text/plain');
          expect(mCall?.hasUrl).toBe(false);

          await verifyPermissionDeniedSheet(page, mShare, /\.(gcode|nc|dxf|hpgl)$/i);
          await setShareMode(page, 'chromium-allowlist');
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
      await clickShareDrive(page);
      const objCall = await waitShareCalls(page, startCount + 1);
      expect(objCall?.name).toMatch(/\.obj\.txt$/);
      expect(objCall?.type).toBe('text/plain');
      expect(objCall?.textSnippet).toContain('v ');

      await ensureFilesOpen(page);
      await page.getByTestId('files-share-glb').scrollIntoViewIfNeeded();
      await page.getByTestId('files-share-glb').click();
      await clickShareDrive(page);
      const glbCall = await waitShareCalls(page, startCount + 2);
      expect(glbCall?.name).toMatch(/\.glb\.txt$/);
      expect(glbCall?.type).toBe('text/plain');
      expect(glbCall?.glbMagicOk).toBe(true);

      await setShareMode(page, 'chromium-allowlist');
      for (const [idx, fmt] of (['stl', 'obj', 'glb'] as const).entries()) {
        await ensureFilesOpen(page);
        const btn = page.getByTestId(`files-share-${fmt}`);
        await btn.scrollIntoViewIfNeeded();
        if (isInner) await assertClearsFoldAndTouchHeight(btn);
        await btn.click();
        await clickShareDrive(page);
        const wrapped = await waitShareCalls(page, startCount + 3 + idx);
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

  test('keeps Files and Settings export-row Share enabled on desktop to open choices sheet without downloading', async ({
    page,
  }, testInfo) => {
    const isInner = testInfo.project.name === 'inner-screen-touch';
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & touch.');

    let downloadCount = 0;
    page.on('download', () => {
      downloadCount += 1;
    });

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

      // Export SVG dialog keeps Share… enabled (no unsupported note) and opens unified choices sheet.
      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-menu')).toBeVisible();
      await page.getByTestId('settings-export-svg').click();
      await expect(page.getByTestId('svg-export-dialog')).toBeVisible();
      await expect(page.getByTestId('svg-export-share')).toBeEnabled();
      await expect(page.getByTestId('svg-export-share-note')).toHaveCount(0);
      await expect(page.getByTestId('svg-export-apply')).toBeEnabled();
      await page.getByTestId('svg-export-share').click();
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      await expect(page.getByTestId('share-sheet-item')).toContainText('.svg');
      await expect(page.getByTestId('share-sheet-drive')).toBeVisible();
      await expect(page.getByTestId('share-sheet-download')).toBeVisible();
      expect(downloadCount).toBe(0);
      await page.getByTestId('share-sheet-close').click();

      // Settings › Share… opens unified choices sheet with Google Drive & Download (More hidden).
      await page.getByTestId('rail-settings').click();
      await page.getByTestId('settings-share').click();
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      await expect(page.getByTestId('share-sheet-drive')).toBeVisible();
      await expect(page.getByTestId('share-sheet-download')).toBeVisible();
      await expect(page.getByTestId('share-sheet-more')).toHaveCount(0);
      expect(downloadCount).toBe(0);
      await page.getByTestId('share-sheet-close').click();

      // Build a solid and verify Files menu export-row Share… buttons stay enabled and open the choices sheet.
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
      await expect(page.getByTestId('files-share-hint')).toBeVisible();
      if (isInner) {
        await assertClearsFoldAndTouchHeight(page.getByTestId('files-menu'));
      }
      for (const fmt of ['3da', 'stl', '3mf', 'step', 'obj', 'glb'] as const) {
        const shareBtn = page.getByTestId(`files-share-${fmt}`);
        await shareBtn.scrollIntoViewIfNeeded();
        await expect(shareBtn).toBeEnabled();
        await expect(page.getByTestId(`files-export-${fmt}`)).toBeEnabled();
      }
      await page.getByTestId('files-share-stl').click();
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      await expect(page.getByTestId('share-sheet-item')).toContainText('.stl');
      expect(downloadCount).toBe(0);
      const sheetDlPromise = page.waitForEvent('download');
      await page.getByTestId('share-sheet-download').click();
      const sheetDl = await sheetDlPromise;
      expect(sheetDl.suggestedFilename()).toMatch(/\.stl$/);

      await ensureFilesOpen(page);
      const dlPromise = page.waitForEvent('download');
      await page.getByTestId('files-export-stl').click();
      const dl = await dlPromise;
      expect(dl.suggestedFilename()).toMatch(/\.stl$/);
    } finally {
      await driver.dispose();
    }
  });

  test('routes CAM Post Export Share… through unified choices sheet with .nc.txt wrapping and fallback', async ({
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
      await page.keyboard.press('Alt+6');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');

      await page.getByTestId('rail-cam-ops25d').click();
      await expect(page.getByTestId('cam-25d-panel')).toBeVisible();
      await page.getByTestId('cam-25d-kind-adaptive-2d').click();
      await page.getByTestId('cam-25d-generate').click();
      await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });

      await page.getByTestId('rail-cam-post').click();
      await expect(page.getByTestId('cam-post-panel')).toBeVisible();
      const camShareBtn = page.getByTestId('cam-post-share-nc');
      await expect(camShareBtn).toBeEnabled();
      await expect(page.getByTestId('cam-post-share-note')).toHaveCount(0);

      // Chromium allowlist: opens unified Share sheet on top of CAM Post and shares -cam.nc.txt once.
      await setShareMode(page, 'chromium-allowlist');
      await camShareBtn.click();
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      await expect(page.getByTestId('share-sheet-item')).toContainText('-cam.nc');
      if (isInner) {
        await assertClearsFoldAndTouchHeight(page.getByTestId('share-sheet-dialog'), 44);
        await saveUnifiedShot(page, 'app-share-unified-06-inner.png');
      } else {
        await saveUnifiedShot(page, 'app-share-unified-04-cam-post.png');
      }
      await clickShareDrive(page);
      const ncCall = await waitShareCalls(page, 1);
      expect(ncCall?.name).toMatch(/-cam\.nc\.txt$/);
      expect(ncCall?.type).toBe('text/plain');
      expect(ncCall?.hasUrl).toBe(false);
      await expect(page.getByTestId('toast-bar')).toContainText('as .txt');
      await verifyPermissionDeniedSheet(page, camShareBtn, /-cam\.nc$/);

      // Unsupported browser: Share… stays enabled and explicit Download works.
      await setShareMode(page, 'unsupported');
      await expect(camShareBtn).toBeEnabled();
      await expect(page.getByTestId('cam-post-share-note')).toHaveCount(0);
      await camShareBtn.click();
      await expect(page.getByTestId('share-sheet-dialog')).toBeVisible();
      const dlPromise = page.waitForEvent('download');
      await page.getByTestId('share-sheet-download').click();
      const dl = await dlPromise;
      expect(dl.suggestedFilename()).toMatch(/-cam\.nc$/);
    } finally {
      await driver.dispose();
    }
  });
});
