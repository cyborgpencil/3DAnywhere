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

const KERNEL_WAIT_MS = 120_000;
const SHOT_DIR = process.env.DRAW_RAIL_SHOT_DIR ?? '';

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

async function verifyModeDropdownAndDocumentStep(page: Page, isInner: boolean): Promise<void> {
  await expect(page.getByTestId('mode-dropdown')).toContainText('Draw');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-ui-mode', 'draw');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  await page.getByTestId('mode-dropdown').click();
  await expect(page.getByTestId('mode-draw')).toBeVisible();
  await expect(page.getByTestId('mode-sketch')).toHaveCount(0);
  await expect(page.getByTestId('mode-svg')).toHaveCount(0);
  await page.keyboard.press('Escape');

  if (isInner) {
    await page.getByTestId('rail-draw-convert').click();
    await page.getByTestId('draw-convert-document').click();
  } else {
    await page.keyboard.press('Alt+4');
  }
  await expect(page.getByTestId('draw-document-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('draw-document-panel')).toHaveCount(0);
}

async function verifyModifyParityAndHatchStep(
  page: Page,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 45, dy: -35 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('rail-modify').click();
  for (const tid of [
    'modify-offset',
    'modify-trim',
    'modify-mirror',
    'modify-hatch',
    'modify-stroke-outline',
    'modify-combine-regions',
  ]) {
    await expect(page.getByTestId(tid)).toBeVisible();
  }
  await page.getByTestId('modify-hatch').click();
  await expect(page.getByTestId('hatch-panel')).toBeVisible();
  await page.getByTestId('hatch-cancel').click();
  await expect(page.getByTestId('hatch-panel')).toHaveCount(0);
}

async function verifyConvertFlyoutAndToMeshStep(
  page: Page,
  harness: HarnessClient,
  sketchId: string,
  isInner: boolean,
): Promise<void> {
  await page.getByTestId('rail-draw-convert').click();
  await expect(page.getByTestId('draw-convert-flyout')).toBeVisible();
  const convertItems = [
    'draw-convert-document',
    'draw-convert-layers',
    'draw-convert-trace',
    'draw-convert-extrude',
    'draw-convert-to-mesh',
    'draw-convert-export-svg',
    'draw-convert-machine',
  ];
  for (const tid of convertItems) {
    await expect(page.getByTestId(tid)).toBeVisible();
  }
  if (isInner) {
    const flyoutBox = await page.getByTestId('draw-convert-flyout').boundingBox();
    if (!flyoutBox) throw new Error('Expected draw-convert-flyout bounding box');
    expect(flyoutBox.x + flyoutBox.width).toBeLessThanOrEqual(376);
    const btnBox = await page.getByTestId('draw-convert-to-mesh').boundingBox();
    expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await saveShot(page, isInner ? 'app-02-inner.png' : 'app-01-desktop.png');

  await page.getByTestId('draw-convert-to-mesh').click();
  let meshBodyId = '';
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const meshBody = Object.values(doc.nodes).find(
        (n) => n.kind === 'body' && n.geometry === 'mesh' && n.sourceKind === 'converted',
      );
      meshBodyId = meshBody?.id ?? '';
      return Boolean(meshBody);
    })
    .toBe(true);

  const afterMesh = await harness.readDocument();
  const origSketch = afterMesh.nodes[sketchId];
  expect(origSketch?.kind).toBe('sketch');
  if (origSketch?.kind === 'sketch') {
    expect(Object.keys(origSketch.entities).length).toBeGreaterThanOrEqual(8);
  }

  await page.getByTestId('rail-undo').click();
  await expect
    .poll(async () => Boolean((await harness.readDocument()).nodes[meshBodyId]))
    .toBe(false);
  await page.getByTestId('rail-redo').click();
  await expect
    .poll(async () => Boolean((await harness.readDocument()).nodes[meshBodyId]))
    .toBe(true);
}

async function verifyExtrudeAndTraceHandoffs(page: Page, isInner: boolean): Promise<void> {
  await page.getByTestId('rail-draw-convert').click();
  await page.getByTestId('draw-convert-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('extrude-cancel').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

  if (isInner) {
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
  } else {
    await page.keyboard.press('Alt+1');
  }
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-ui-mode', 'draw');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', /sketch|3d-view/);

  await page.getByTestId('rail-draw-convert').click();
  await page.getByTestId('draw-convert-trace').click();
  await expect(page.getByTestId('trace-panel')).toBeVisible();
  await page.getByTestId('trace-cancel').click();
  await expect(page.getByTestId('trace-panel')).toHaveCount(0);
}

test.describe('Draw Mode Phase 4 — Unified Rail & Sketch-to-Mesh', () => {
  test('restores legacy Sketch + SVG modes and hides Convert flyout when ?flag-drawMode=0 opts out', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Opt-out gate check');
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page, drawModeOptOutPath());
    await expect(page.getByTestId('rail-draw-convert')).toHaveCount(0);
    await page.getByTestId('mode-dropdown').click();
    await expect(page.getByTestId('mode-sketch')).toBeVisible();
    await expect(page.getByTestId('mode-svg')).toBeVisible();
    await expect(page.getByTestId('mode-draw')).toHaveCount(0);
    assertNoErrors();
  });

  test('provides unified Draw Mode rail, Alt+4 document shortcut, Modify parity, Convert -> To Mesh + Undo/Redo, Extrude & Trace', async ({
    page,
  }, testInfo) => {
    test.setTimeout(KERNEL_WAIT_MS);
    const isInner = testInfo.project.name === 'inner-screen-touch';
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');
      const sketchId = (await harness.readDocument()).activeSketchId;
      if (!sketchId) throw new Error('Expected active sketchId');

      await verifyModeDropdownAndDocumentStep(page, isInner);
      await verifyModifyParityAndHatchStep(page, driver);
      await verifyConvertFlyoutAndToMeshStep(page, harness, sketchId, isInner);
      await verifyExtrudeAndTraceHandoffs(page, isInner);
    } finally {
      await driver.dispose();
    }
    assertNoErrors();
  });

  test('extrudes finished XZ sketch in 2D folder via Draw Convert and Part Extrude even when Sketch 1 is blank', async ({
    page,
  }, testInfo) => {
    test.setTimeout(KERNEL_WAIT_MS);
    const isInner = testInfo.project.name === 'inner-screen-touch';
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Leave Sketch 1 blank and create Sketch 2 on Front (XZ) plane, draw closed rect, Finish -> 2D folder.
      await page.getByTestId('bottom-tab-add').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.getByTestId('new-sketch-plane-xz').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      const xzSketchId = (await harness.readDocument()).activeSketchId;
      expect(xzSketchId).toBeTruthy();

      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 60, dy: -45 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-sketch-plane').click();
      await page.getByTestId('sketch-plane-finish').click();
      await expect
        .poll(async () => {
          const doc = await harness.readDocument();
          const f2d = Object.values(doc.nodes).find((n) => n.kind === 'folder' && n.role === '2d');
          return Boolean(
            doc.activeSketchId === null &&
            f2d &&
            xzSketchId &&
            doc.nodes[xzSketchId]?.parentId === f2d.id,
          );
        })
        .toBe(true);

      // (a) Draw Mode Convert > Extrude Solid opens ExtrudePanel cleanly with zero warning toast.
      await page.getByTestId('rail-draw-convert').click();
      await expect(page.getByTestId('draw-convert-extrude')).toBeEnabled();
      await page.getByTestId('draw-convert-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('extrude-cancel').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

      // (b) Return to Draw -> switch to Part mode without selecting in Outliner -> Part Extrude builds 1 solid.
      if (isInner) {
        await page.getByTestId('mode-dropdown').click();
        await page.getByTestId('mode-part').click();
      } else {
        await page.keyboard.press('Alt+2');
      }
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible({ timeout: 20_000 });
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(
          async () => {
            const st = await harness.readHarnessState();
            return st.model?.status === 'ok' ? st.model.shapes.length : -1;
          },
          { timeout: 60_000 },
        )
        .toBe(1);
    } finally {
      await driver.dispose();
    }
    assertNoErrors();
  });
});
