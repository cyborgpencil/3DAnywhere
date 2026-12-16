import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  resolveAppEntryPath,
  type HarnessClient,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function hooksEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramHooks', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function readGizmoCenter(page: Page): Promise<{ readonly x: number; readonly y: number }> {
  const layer = page.getByTestId('move-gizmo-layer');
  await expect(layer).toBeVisible();
  const rawX = await layer.getAttribute('data-center-x');
  const rawY = await layer.getAttribute('data-center-y');
  const x = Number(rawX);
  const y = Number(rawY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error(`Invalid gizmo center attrs: (${String(rawX)}, ${String(rawY)})`);
  }
  return { x, y };
}

async function expectGizmoNotStuckLeft(
  page: Page,
  viewportWidth: number,
): Promise<{
  readonly x: number;
  readonly y: number;
}> {
  const center = await readGizmoCenter(page);
  expect(center.x).toBeGreaterThan(viewportWidth * 0.25);
  return center;
}

async function expectOkHookShape(harness: HarnessClient): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(1);
  const model = (await harness.readHarnessState()).model;
  const shape = model?.shapes[0];
  if (!shape) throw new Error('Expected generated hook shape');
  const dx = shape.boundingBoxMm.max.x - shape.boundingBoxMm.min.x;
  const dy = shape.boundingBoxMm.max.y - shape.boundingBoxMm.min.y;
  expect(dx).toBeGreaterThan(55);
  expect(dy).toBeGreaterThan(100);
}

test.use({ actionTimeout: 15_000 });

test.describe('Transform gizmo anchoring & Parametric Hook render journey', () => {
  test('anchors Sketch Move, Part Move/Rotate/Scale gizmos to selection center and preserves Hook preview & Edit Params', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'inner-screen-pen',
      'Covered on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, hooksEnabledEntryPath());
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      const sketchBox = await page
        .getByRole('application', { name: '3DAnywhere canvas' })
        .boundingBox();
      if (!sketchBox) throw new Error('sketch canvas missing');
      const cx = sketchBox.x + sketchBox.width / 2;

      // 1. Sketch mode: off-center rectangle anchors Sketch Move gizmo on the rectangle, not origin
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 80, dy: -40 });
      await driver.tap({ dx: 180, dy: 40 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-select').click();
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      const skOrigin = page.getByTestId('move-gizmo-origin');
      await expect(skOrigin).toBeVisible();
      const skCx = Number(await skOrigin.getAttribute('cx'));
      expect(skCx).toBeGreaterThan(cx + 60);
      await page.getByTestId('move-cancel').click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveCount(0);

      // 2. Part mode Parametric Hook: live cyan ghost survives mm/in toggle, Edit Params updates in place
      await harness.startKernel();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await waitForKernel(page);

      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-param-addon').click();
      await page.getByTestId('param-addon-def-hook').click();
      await page.getByTestId('param-addon-configure').click();
      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
      await expect(canvas).toHaveAttribute('data-tool-preview-extent', /^\d+\.\dx\d+\.\d$/);

      await page.getByTestId('rail-units-toggle').click();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
      await page.getByTestId('rail-units-toggle').click();
      await expect(canvas).toHaveAttribute('data-tool-preview', 'add');

      await page.getByTestId('param-addon-generate').click();
      await expectOkHookShape(harness);

      // Select the Hook body so Edit Params context CTA appears, then reopen in Configure edit mode
      await driver.tap({ dx: 0, dy: 0 });
      await expect(canvas).toHaveAttribute('data-selected-count', '1');
      const editParamsBtn = page.getByTestId('bottom-ctx-action-0');
      await expect(editParamsBtn).toBeVisible();
      await expect(editParamsBtn).toHaveText(/Params/i);
      await editParamsBtn.click();
      await expect(page.getByTestId('param-addon-editing-badge')).toBeVisible();
      await page.getByTestId('param-addon-preset-round-s-hook').click();
      await page.getByTestId('param-addon-generate').click();
      await expect
        .poll(
          async () => {
            const doc = await harness.readDocument();
            const st = await harness.readHarnessState();
            const comp = Object.values(doc.nodes).find((n) => n.kind === 'component');
            const sweepFeat = comp?.features.find((f) => f.kind === 'sweep');
            if (!sweepFeat || st.model?.status !== 'ok') return false;
            return st.model.shapes.some((s) => s.featureId === sweepFeat.id);
          },
          { timeout: 60_000 },
        )
        .toBe(true);
      await expectOkHookShape(harness);

      // Draw/Sketch mode CTA never offers an internal cap circle sketch
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-draw').click();
      await expect(page.getByRole('button', { name: /Cap .*Sketch/i })).toHaveCount(0);
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();

      // 3. Part Move / Rotate / Scale gizmos stay anchored at hook center, follow drag, & survive commit
      await expect(canvas).toBeVisible();
      const canvasBox = await canvas.boundingBox();
      if (!canvasBox) throw new Error('world-view-canvas missing');
      await expect
        .poll(
          async () => {
            if ((await canvas.getAttribute('data-selected-count')) !== '1') {
              await driver.tap({ dx: 0, dy: 0 });
            }
            return canvas.getAttribute('data-selected-count');
          },
          { timeout: 15_000, intervals: [250, 500, 1000] },
        )
        .toBe('1');
      await page.getByTestId('rail-move').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      const moveStartCenter = await expectGizmoNotStuckLeft(page, canvasBox.width);

      await page.getByTestId('rail-rotate').click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
        'data-gizmo-mode',
        'rotate',
      );
      await expectGizmoNotStuckLeft(page, canvasBox.width);

      await page.getByTestId('rail-scale').click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
        'data-gizmo-mode',
        'scale',
      );
      await expectGizmoNotStuckLeft(page, canvasBox.width);

      await page.getByTestId('move-mode-move').click();
      const layer = page.getByTestId('move-gizmo-layer');
      const tipX = Number(await layer.getAttribute('data-x-tip-x'));
      const tipY = Number(await layer.getAttribute('data-x-tip-y'));
      await page.mouse.move(tipX, tipY);
      await page.mouse.down();
      await page.mouse.move(tipX + 90, tipY + 45, { steps: 8 });
      await page.mouse.up();

      const draggedCenter = await expectGizmoNotStuckLeft(page, canvasBox.width);
      expect(draggedCenter.x).toBeGreaterThan(moveStartCenter.x + 25);

      await page.getByTestId('move-mode-rotate').click();
      const draggedRotateCenter = await expectGizmoNotStuckLeft(page, canvasBox.width);
      expect(draggedRotateCenter.x).toBeGreaterThan(moveStartCenter.x + 25);

      await page.getByTestId('move-mode-scale').click();
      const draggedScaleCenter = await expectGizmoNotStuckLeft(page, canvasBox.width);
      expect(draggedScaleCenter.x).toBeGreaterThan(moveStartCenter.x + 25);

      // Commit Move and verify selection survives OCCT rebuild for immediate follow-up Rotate/Scale/Move
      await page.getByTestId('move-apply').click();
      await expect(page.getByTestId('move-panel')).toHaveCount(0);
      await expect
        .poll(
          async () => {
            const st = await harness.readHarnessState();
            const shape = st.model?.status === 'ok' ? st.model.shapes[0] : null;
            return shape ? shape.boundingBoxMm.min.x : -999;
          },
          { timeout: 30_000 },
        )
        .toBeGreaterThan(-20);
      await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
        'data-selected-count',
        '1',
        { timeout: 15_000 },
      );

      await page.getByTestId('rail-rotate').click();
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('transform-empty-note')).toHaveCount(0);
      const afterCommitCenter = await expectGizmoNotStuckLeft(page, canvasBox.width);
      expect(afterCommitCenter.x).toBeGreaterThan(moveStartCenter.x + 25);
      await page.getByTestId('move-cancel').click();

      // 4. Outliner selection with Scale tool also anchors at selection center (not stuck left)
      await driver.tap({
        dx: -Math.round(canvasBox.width * 0.25),
        dy: -Math.round(canvasBox.height * 0.25),
      });
      if ((await page.getByTestId('outliner-panel').count()) === 0) {
        await page.getByTestId('rail-pull-right').click();
        await expect(page.getByTestId('outliner-panel')).toBeVisible();
      }
      const paramRow = page.locator('[data-testid^="outliner-name-param:"]').first();
      await expect(paramRow).toBeVisible();
      await paramRow.click();
      await expect(page.locator('[data-testid^="outliner-row-param:"]').first()).toHaveAttribute(
        'data-selected',
        'true',
      );
      await page.getByTestId('rail-scale').click();
      await expect(page.getByTestId('move-gizmo-layer')).toHaveAttribute(
        'data-gizmo-mode',
        'scale',
      );
      const outlinerScaleCenter = await expectGizmoNotStuckLeft(page, canvasBox.width);
      expect(outlinerScaleCenter.x).toBeGreaterThan(moveStartCenter.x + 25);

      expect(errors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });
});
