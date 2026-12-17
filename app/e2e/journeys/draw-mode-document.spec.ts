import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  resolveAppEntryPath,
  type HarnessClient,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.DRAW_DOC_SHOT_DIR ?? '';

function drawModeOptOutPath(): string {
  const base = resolveAppEntryPath();
  return base.includes('?') ? `${base}&flag-drawMode=0` : `${base}?flag-drawMode=0`;
}

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

function trackPageErrors(page: Page): () => void {
  const errors: string[] = [];
  const onConsole = (msg: ConsoleMessage): void => {
    if (msg.type() === 'error') errors.push(msg.text());
  };
  const onPageError = (err: Error): void => {
    errors.push(err.message);
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  return () => {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    expect(errors).toEqual([]);
  };
}

async function createAndVerifyDocumentStep(
  page: Page,
  harness: HarnessClient,
  isInnerScreen: boolean,
): Promise<string> {
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-draw-doc-btn')).toBeVisible();
  await page.getByTestId('outliner-draw-doc-btn').click();
  await expect(page.getByTestId('draw-document-panel')).toBeVisible();
  await page.getByTestId('draw-doc-create-empty').click();

  let docId = '';
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const found = Object.values(doc.nodes).find((n) => n.kind === 'svg-document');
      docId = found?.id ?? '';
      return found?.kind === 'svg-document' ? found.preset : null;
    })
    .toBe('a4');

  await expect(page.getByTestId('sketch-artboards')).toBeVisible();
  await expect(page.getByTestId(`sketch-artboard-${docId}`)).toBeVisible();

  if (isInnerScreen) {
    const panelBox = await page.getByTestId('draw-document-panel').boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) {
      expect(panelBox.x).toBeGreaterThanOrEqual(80);
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
    }
    for (const tid of ['draw-doc-new-sketch', 'draw-doc-bg-color', 'draw-doc-unit-in']) {
      const box = await page.getByTestId(tid).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  }
  return docId;
}

async function editDocumentPropsStep(
  page: Page,
  harness: HarnessClient,
  docId: string,
  isInnerScreen: boolean,
): Promise<void> {
  await page.getByTestId('draw-doc-preset').selectOption('carvera-air');
  await expect
    .poll(async () => {
      const node = (await harness.readDocument()).nodes[docId];
      return node?.kind === 'svg-document'
        ? `${String(node.widthMm)}x${String(node.heightMm)}`
        : '';
    })
    .toBe('300x200');

  await page.getByTestId('draw-doc-viewbox-auto').uncheck();
  await page.getByTestId('draw-doc-vb-w').fill('250');
  await expect
    .poll(async () => {
      const node = (await harness.readDocument()).nodes[docId];
      return node?.kind === 'svg-document' ? node.viewBox.width : 0;
    })
    .toBe(250);

  await page.getByTestId('draw-doc-bg-grid').click();
  await page.getByTestId('draw-doc-bg-color').click();
  await page.getByTestId('draw-doc-bg-hex').fill('#0f172a');
  await expect
    .poll(async () => {
      const node = (await harness.readDocument()).nodes[docId];
      return node?.kind === 'svg-document' ? node.background.colorHex : '';
    })
    .toBe('#0f172a');

  await page.getByTestId('draw-doc-export-stroke').fill('0.35');
  await page.getByTestId('draw-doc-unit-in').click();
  await expect
    .poll(async () => {
      const node = (await harness.readDocument()).nodes[docId];
      return node?.kind === 'svg-document'
        ? `${node.units}:${String(node.exportSettings.strokeWidthMm)}`
        : '';
    })
    .toBe('in:0.35');

  await saveShot(page, isInnerScreen ? 'app-02-inner.png' : 'app-01-desktop.png');
}

async function sketchAndImportInDocStep(
  page: Page,
  harness: HarnessClient,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
  docId: string,
): Promise<string> {
  await page.getByTestId('draw-doc-new-sketch').click();
  await expect(page.getByTestId('draw-document-panel')).toHaveCount(0);
  if (await page.getByTestId('outliner-close').isVisible()) {
    await page.getByTestId('outliner-close').click();
  }
  let childSketchId = '';
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const activeId = doc.activeSketchId;
      if (!activeId || doc.nodes[activeId]?.parentId !== docId) return null;
      childSketchId = activeId;
      return activeId;
    })
    .not.toBeNull();

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 45, dy: -35 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-sketch-plane').click();
  await page.getByTestId('sketch-plane-finish').click();
  await expect
    .poll(async () => (await harness.readDocument()).nodes[childSketchId]?.parentId)
    .toBe(docId);

  const sampleSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="30mm" height="20mm" viewBox="0 0 30 20"><rect x="2" y="2" width="20" height="10"/></svg>';
  await page.getByTestId('svg-open-input').setInputFiles({
    name: 'artboard-part.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(sampleSvg, 'utf8'),
  });
  await expect(page.getByTestId('svg-import-dialog')).toBeVisible();
  await page.getByTestId('svg-place-document').click();
  await page.getByTestId('svg-import-apply').click();
  await expect(page.getByTestId('svg-report-done')).toBeVisible();
  await page.getByTestId('svg-report-done').click();

  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const children = Object.values(doc.nodes).filter(
        (n) => n.kind === 'sketch' && n.parentId === docId,
      );
      return children.length;
    })
    .toBe(2);
  return childSketchId;
}

async function exportAndDeleteDocStep(
  page: Page,
  harness: HarnessClient,
  docId: string,
  childSketchId: string,
): Promise<void> {
  if (!(await page.getByTestId(`outliner-doc-settings-${docId}`).isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await page.getByTestId(`outliner-doc-settings-${docId}`).click();
  await expect(page.getByTestId('draw-document-panel')).toBeVisible();
  await page.getByTestId('draw-doc-export-svg').click();
  await expect(page.getByTestId('svg-export-dialog')).toBeVisible();
  await expect(page.getByTestId('svg-export-viewbox')).toContainText('artboard 300 × 200 mm');
  await expect(page.getByTestId('svg-export-stroke')).toHaveValue('0.35');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('svg-export-dialog')).toHaveCount(0);

  await page.getByTestId('draw-doc-delete').click();
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const f2d = Object.values(doc.nodes).find((n) => n.kind === 'folder' && n.role === '2d');
      return !doc.nodes[docId] && Boolean(f2d && doc.nodes[childSketchId]?.parentId === f2d.id);
    })
    .toBe(true);

  await page.getByTestId('rail-undo').click();
  await expect
    .poll(async () => (await harness.readDocument()).nodes[docId]?.kind)
    .toBe('svg-document');
}

async function runDrawDocumentJourney(
  page: Page,
  isInnerScreen: boolean,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
): Promise<void> {
  page.setDefaultTimeout(15_000);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  const docId = await createAndVerifyDocumentStep(page, harness, isInnerScreen);
  await editDocumentPropsStep(page, harness, docId, isInnerScreen);
  const childSketchId = await sketchAndImportInDocStep(page, harness, driver, docId);
  await exportAndDeleteDocStep(page, harness, docId, childSketchId);
}

test.describe('Draw Mode Phase 3: SVG Document Artboard & Settings', () => {
  test('drawMode opt-out (?flag-drawMode=0) keeps Document controls hidden cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Opt-out gate check.');
    await gotoApp(page, drawModeOptOutPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-draw-doc-btn')).toHaveCount(0);
  });

  test('desktop-mouse: Document artboard, settings, sketch/SVG import inside doc, export & undo', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(120_000);
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    await runDrawDocumentJourney(page, false, driver);
    assertNoErrors();
  });

  test('inner-screen-touch: crease-safe DocumentSettingsPanel & >=44px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen journey.');
    test.setTimeout(120_000);
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    await runDrawDocumentJourney(page, true, driver);
    assertNoErrors();
  });
});
