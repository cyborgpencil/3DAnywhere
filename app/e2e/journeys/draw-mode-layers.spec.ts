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
const SHOT_DIR = process.env.DRAW_LAYERS_SHOT_DIR ?? '';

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

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectShapeCount(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(count);
}

async function runAutoSendAndExtrudeStep(
  page: Page,
  harness: HarnessClient,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
  sketch1Id: string,
): Promise<string> {
  // 1. Draw rectangle on Sketch 1 and Finish -> auto-sends to 2D folder in 1 undo step.
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 80, dy: -60 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-sketch-plane').click();
  await expect(page.getByTestId('sketch-plane-finish')).toBeVisible();
  await page.getByTestId('sketch-plane-finish').click();

  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const f2d = Object.values(doc.nodes).find((n) => n.kind === 'folder' && n.role === '2d');
      return f2d && doc.nodes[sketch1Id]?.parentId === f2d.id ? f2d.id : null;
    })
    .not.toBeNull();

  // 1-step Undo pulls Sketch 1 back out of 2D folder, Redo puts it back inside.
  await page.getByTestId('rail-undo').click();
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const f2d = Object.values(doc.nodes).find((n) => n.kind === 'folder' && n.role === '2d');
      return !f2d || doc.nodes[sketch1Id]?.parentId !== f2d.id;
    })
    .toBe(true);
  await page.getByTestId('rail-redo').click();
  await expect
    .poll(async () => {
      const doc = await harness.readDocument();
      const f2d = Object.values(doc.nodes).find((n) => n.kind === 'folder' && n.role === '2d');
      return Boolean(f2d && doc.nodes[sketch1Id]?.parentId === f2d.id);
    })
    .toBe(true);

  // 2. Extrude from Sketch 1 while it sits inside 2D folder -> Part body still builds.
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expectShapeCount(harness, 1);

  // 3. Create 3D Sketch, place a 3D line, Finish -> auto-sends to 2D folder too.
  await page.getByTestId('rail-part-sketch').click();
  await page.getByTestId('part-sketch-3d').click();
  await expect(page.getByTestId('sketch-3d-strip')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('sketch-3d-coord-x').fill('15');
  await page.getByTestId('sketch-3d-coord-y').fill('5');
  await page.getByTestId('sketch-3d-coord-z').fill('10');
  await page.getByTestId('sketch-3d-place').click();
  await page.getByTestId('sketch-finish-btn').click();

  const docAfter3d = await harness.readDocument();
  const f2d = Object.values(docAfter3d.nodes).find((n) => n.kind === 'folder' && n.role === '2d');
  const sk3d = Object.values(docAfter3d.nodes).find((n) => n.kind === 'sketch' && n.space === '3d');
  if (!f2d || !sk3d) throw new Error('Expected 2D folder and 3D sketch');
  expect(sk3d.parentId).toBe(f2d.id);
  return f2d.id;
}

async function runLayerCrudAndCascadeStep(
  page: Page,
  harness: HarnessClient,
  isInnerScreen: boolean,
  folder2dId: string,
  sketch1Id: string,
): Promise<string> {
  // 4. Open Outliner -> verify 2D folder + open DrawLayersPanel.
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId(`outliner-row-${folder2dId}`)).toBeVisible();
  await page.getByTestId('outliner-open-draw-layers').click();
  await expect(page.getByTestId('draw-layers-panel')).toBeVisible();
  if (isInnerScreen) {
    const box = await page.getByTestId('draw-layers-panel').boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(84);
      expect(box.x + box.width).toBeLessThanOrEqual(376);
    }
    const addBox = await page.getByTestId('draw-layers-add').boundingBox();
    expect(addBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  // 5. Add 2 layers, rename Layer 1 -> Cut Paths, reorder Layer 2 up, move Sketch 1 -> Cut Paths.
  await page.getByTestId('draw-layers-add').click();
  await page.getByTestId('draw-layers-add').click();
  const docLayers = await harness.readDocument();
  const layerIds = Object.values(docLayers.nodes)
    .filter((n) => n.kind === 'draw-layer')
    .map((n) => n.id);
  expect(layerIds).toHaveLength(2);
  const [layer1Id, layer2Id] = layerIds as [string, string];

  await page.getByTestId(`draw-layer-rename-${layer1Id}`).click();
  await page.getByTestId(`draw-layer-rename-input-${layer1Id}`).fill('Cut Paths');
  await page.getByTestId(`draw-layer-rename-input-${layer1Id}`).press('Enter');
  await expect(page.getByTestId(`draw-layer-select-${layer1Id}`)).toContainText('Cut Paths');

  await page.getByTestId(`draw-layer-up-${layer2Id}`).click();
  await expect
    .poll(async () => {
      const d = await harness.readDocument();
      const folder = d.nodes[folder2dId];
      if (folder?.kind !== 'folder') return false;
      return folder.childIds.indexOf(layer2Id) < folder.childIds.indexOf(layer1Id);
    })
    .toBe(true);

  await page.getByTestId(`draw-sketch-layer-select-${sketch1Id}`).selectOption(layer1Id);
  await expect
    .poll(async () => (await harness.readDocument()).nodes[sketch1Id]?.parentId)
    .toBe(layer1Id);
  await saveShot(page, isInnerScreen ? 'app-02-inner.png' : 'app-01-desktop.png');

  // 6. Hide Cut Paths eye -> Outliner cascades hiddenByParent to Sketch 1, then unhide.
  await page.getByTestId(`draw-layer-vis-${layer1Id}`).click();
  await expect(page.getByTestId(`outliner-vis-${sketch1Id}`)).toHaveAttribute(
    'data-hidden-by-parent',
    'true',
  );
  await page.getByTestId(`draw-layer-vis-${layer1Id}`).click();
  await expect(page.getByTestId(`outliner-vis-${sketch1Id}`)).toHaveAttribute(
    'data-hidden-by-parent',
    'false',
  );
  return layer1Id;
}

async function runLockExportAndDeleteStep(
  page: Page,
  harness: HarnessClient,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
  folder2dId: string,
  layer1Id: string,
  sketch1Id: string,
): Promise<void> {
  // 7. Lock Cut Paths -> entity edits/adds blocked while Export SVG still works!
  await page.getByTestId(`draw-layer-lock-${layer1Id}`).click();
  await expect(page.getByTestId(`draw-layer-lock-${layer1Id}`)).toHaveAttribute(
    'data-locked',
    'true',
  );
  await page.getByTestId('draw-layers-close').click();

  await page.getByTestId(`outliner-more-${sketch1Id}`).click();
  await page.getByTestId(`outliner-edit-sketch-${sketch1Id}`).click();
  await expect.poll(async () => (await harness.readDocument()).activeSketchId).toBe(sketch1Id);
  await expect(page.getByTestId('mode-dropdown')).toContainText('Draw');
  if (await page.getByTestId('outliner-close').isVisible()) {
    await page.getByTestId('outliner-close').click();
  }
  const skBefore = (await harness.readDocument()).nodes[sketch1Id];
  const entityCountBefore = skBefore?.kind === 'sketch' ? Object.keys(skBefore.entities).length : 0;
  expect(entityCountBefore).toBeGreaterThan(0);

  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: -30, dy: 20 });
  await expect(page.getByTestId('toast-bar')).toContainText(/locked/i);
  const skAfterAttempt = (await harness.readDocument()).nodes[sketch1Id];
  const entityCountAfter =
    skAfterAttempt?.kind === 'sketch' ? Object.keys(skAfterAttempt.entities).length : 0;
  expect(entityCountAfter).toBe(entityCountBefore);

  await page.getByTestId('rail-settings').click();
  await page.getByTestId('settings-export-svg').click();
  await expect(page.getByTestId('svg-export-dialog')).toBeVisible();
  await expect(page.getByTestId('svg-export-apply')).toBeEnabled();
  await page.keyboard.press('Escape');

  // 8. Unlock & delete Cut Paths -> Sketch 1 promoted cleanly back into 2D folder!
  if (!(await page.getByTestId('outliner-open-draw-layers').isVisible())) {
    await page.getByTestId('rail-pull-right').click();
  }
  await page.getByTestId('outliner-open-draw-layers').click();
  await page.getByTestId(`draw-layer-lock-${layer1Id}`).click();
  await page.getByTestId(`draw-layer-delete-${layer1Id}`).click();
  await expect
    .poll(async () => (await harness.readDocument()).nodes[sketch1Id]?.parentId)
    .toBe(folder2dId);
}

async function runDrawLayersJourney(
  page: Page,
  isInnerScreen: boolean,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
): Promise<void> {
  page.setDefaultTimeout(15_000);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);
  const sketch1Id = (await harness.readDocument()).activeSketchId;
  if (!sketch1Id) throw new Error('Expected active sketch1Id');
  const folder2dId = await runAutoSendAndExtrudeStep(page, harness, driver, sketch1Id);
  const layer1Id = await runLayerCrudAndCascadeStep(
    page,
    harness,
    isInnerScreen,
    folder2dId,
    sketch1Id,
  );
  await runLockExportAndDeleteStep(page, harness, driver, folder2dId, layer1Id, sketch1Id);
}

test.describe('Draw Mode Phase 2: Outliner 2D Folder, Layers & Auto-Send', () => {
  test('drawMode opt-out (?flag-drawMode=0) keeps 2D folder/layer controls hidden cleanly', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Opt-out gate check.');
    await gotoApp(page, drawModeOptOutPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expect(page.getByTestId('sketch-finish-btn')).toHaveCount(0);
    await page.getByTestId('rail-sketch-plane').click();
    await expect(page.getByTestId('sketch-plane-finish')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-draw-layers-btn')).toHaveCount(0);
  });

  test('desktop-mouse: auto-send, 2D folder/layer CRUD, eye/lock cascades & non-destructive delete', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(120_000);
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    await runDrawLayersJourney(page, false, driver);
    assertNoErrors();
  });

  test('inner-screen-touch: crease-safe DrawLayersPanel & layer controls >= 44px', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen journey.');
    test.setTimeout(120_000);
    const assertNoErrors = trackPageErrors(page);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    await runDrawLayersJourney(page, true, driver);
    assertNoErrors();
  });
});
