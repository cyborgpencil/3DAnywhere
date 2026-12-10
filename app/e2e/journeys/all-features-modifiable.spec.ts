import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { projectWorldToScreen } from '@3da/render';
import { createHarnessClient, createInputDriver, type HarnessClient, gotoApp } from '../drivers';
import { settledCamera } from '../drivers/cameraFrames';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

function componentFeatures(doc: ProjectDocument) {
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? comp.features : [];
}

async function seedBox(page: Page, testInfo: TestInfo, dx = 55, dy = 40): Promise<void> {
  const driver = await createInputDriver(page, testInfo);
  try {
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -dx, dy });
    await driver.tap({ dx, dy: -dy });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await waitForKernel(page);
    await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  } finally {
    await driver.dispose();
  }
}

async function clickTopEdge(page: Page, harness: HarnessClient): Promise<void> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const canvasBox = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !canvasBox) throw new Error('missing shape or world-view-canvas');
  const b = shape.boundingBoxMm;
  const pt = projectWorldToScreen(
    { x: b.max.x, y: (b.min.y + b.max.y) / 2, z: b.max.z },
    snap.camera,
    { width: canvasBox.width, height: canvasBox.height },
  );
  await page.mouse.click(canvasBox.x + pt.x, canvasBox.y + pt.y);
}

test.describe('All features modifiable (Option B)', () => {
  test('desktop: cross-kind Extrude/Cut & Fillet/Chamfer, pre-feature context toggle, universal Re-pick, and Outliner construct Edit…', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    // 1. Seed Extrude 1 + second sketch + Extrude 2, then convert Extrude 2 -> Cut via replaceFeatureCommand.
    await seedBox(page, testInfo);
    const driver2 = await createInputDriver(page, testInfo);
    try {
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver2.tap({ dx: -25, dy: 20 });
      await driver2.tap({ dx: 25, dy: -20 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-op-new')).toBeVisible();
      await page.getByTestId('extrude-op-new').click();
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    } finally {
      await driver2.dispose();
    }

    const featsAfterExtrudes = componentFeatures(await harness.readDocument());
    const extrude2 = featsAfterExtrudes.find((f, idx) => idx === 1 && f.kind === 'extrude');
    expect(extrude2?.kind).toBe('extrude');
    if (!extrude2) throw new Error('Expected second extrude feature');

    await page.getByTestId('rail-features').click();
    await page.getByTestId(`timeline-edit-${extrude2.id}`).click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    // Pre-feature context toggle in StatusPill works with zero undo writes.
    await expect(page.getByTestId('edit-preview-mode-toggle')).toBeVisible();
    await expect(page.getByTestId('edit-preview-pre')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('edit-preview-full').click();
    await expect(page.getByTestId('edit-preview-full')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('edit-preview-pre').click();

    await page.getByTestId('extrude-op-cut').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    expect(componentFeatures(await harness.readDocument())[1]?.kind).toBe('cut');
    await page.keyboard.press('Control+z');
    expect(componentFeatures(await harness.readDocument())[1]?.kind).toBe('extrude');
    await page.keyboard.press('Control+z');

    // 2. Create Fillet 1, reopen it, verify Mode toggle -> Chamfer & broken-ref universal Re-pick.
    await page.keyboard.press('Shift+F');
    await settledCamera(() => harness.readHarnessState());
    await clickTopEdge(page, harness);
    await expect(page.getByTestId('fillet-apply')).toBeEnabled();
    await page.getByTestId('fillet-apply').click();
    await expect(page.getByTestId('fillet-panel')).toHaveCount(0);

    const filletFeat = componentFeatures(await harness.readDocument()).find(
      (f) => f.kind === 'fillet',
    );
    if (!filletFeat) throw new Error('Expected Fillet feature');
    if (
      !(await page
        .getByTestId(`timeline-edit-${filletFeat.id}`)
        .isVisible()
        .catch(() => false))
    ) {
      await page.getByTestId('rail-features').click();
    }
    await page.getByTestId(`timeline-edit-${filletFeat.id}`).click();
    await expect(page.getByTestId('fillet-mode')).toBeVisible();
    await page.getByTestId('fillet-mode-chamfer').click();
    await page.getByTestId('fillet-apply').click();
    await expect(page.getByTestId('fillet-panel')).toHaveCount(0);
    const updatedFillet = componentFeatures(await harness.readDocument()).find(
      (f) => f.id === filletFeat.id,
    );
    expect(updatedFillet?.kind === 'fillet' ? updatedFillet.mode : null).toBe('chamfer');
    await page.keyboard.press('Control+z');
    const undoneFillet = componentFeatures(await harness.readDocument()).find(
      (f) => f.id === filletFeat.id,
    );
    expect(undoneFillet?.kind === 'fillet' ? undoneFillet.mode : null).toBe('fillet');

    // 3. Broken-reference universal Re-pick button + inline banner on Fillet when Extrude 1 is suppressed.
    const extrude1 = componentFeatures(await harness.readDocument()).find(
      (f) => f.kind === 'extrude',
    );
    if (extrude1) {
      if (
        !(await page
          .getByTestId(`timeline-suppress-${extrude1.id}`)
          .isVisible()
          .catch(() => false))
      ) {
        await page.getByTestId('rail-features').click();
      }
      await page.getByTestId(`timeline-suppress-${extrude1.id}`).click();
      const repick = page.getByTestId(`timeline-repick-${filletFeat.id}`);
      await expect(repick).toBeVisible({ timeout: 60_000 });
      await expect(repick).toContainText('Re-pick');
      await repick.click();
      await expect(page.getByTestId('feature-repick-banner')).toBeVisible();
      await page.getByTestId('fillet-cancel').click();
      if (
        !(await page
          .getByTestId(`timeline-suppress-${extrude1.id}`)
          .isVisible()
          .catch(() => false))
      ) {
        await page.getByTestId('rail-features').click();
      }
      await page.getByTestId(`timeline-suppress-${extrude1.id}`).click();
    }

    // 4. Construction Plane & Point Outliner Edit… + Undo.
    const ensureOutlinerOpen = async () => {
      if ((await page.getByTestId('outliner-panel').count()) === 0) {
        await page.getByTestId('rail-pull-right').click();
        await expect(page.getByTestId('outliner-panel')).toBeVisible();
      }
    };
    await ensureOutlinerOpen();
    await page.getByTestId('outliner-construct').click();
    await page.getByTestId('outliner-add-plane').click();
    await page.getByTestId('add-plane-offset-input').fill('25');
    await page.getByTestId('add-plane-apply').click();
    await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);

    await ensureOutlinerOpen();
    await page.getByTestId('outliner-construct').click();
    await page.getByTestId('outliner-add-point').click();
    await page.getByTestId('add-point-z').fill('12');
    await page.getByTestId('add-point-apply').click();
    await expect(page.getByTestId('add-point-panel')).toHaveCount(0);

    const docWithConstruct = await harness.readDocument();
    const planeNode = Object.values(docWithConstruct.nodes).find(
      (n) => n.kind === 'plane' && n.source.kind === 'offset',
    );
    const pointNode = Object.values(docWithConstruct.nodes).find((n) => n.kind === 'point');
    if (!planeNode || !pointNode) throw new Error('Expected construction Plane and Point');

    await ensureOutlinerOpen();
    await page.getByTestId(`outliner-more-${planeNode.id}`).click();
    await page.getByTestId(`outliner-edit-${planeNode.id}`).click();
    await expect(page.getByTestId('construct-editing-badge')).toBeVisible();
    await page.getByTestId('add-plane-offset-input').fill('40');
    await page.getByTestId('add-plane-apply').click();
    await expect(page.getByTestId('add-plane-panel')).toHaveCount(0);

    const docAfterPlaneEdit = await harness.readDocument();
    const updatedPlane = docAfterPlaneEdit.nodes[planeNode.id];
    expect(
      updatedPlane?.kind === 'plane' && updatedPlane.source.kind === 'offset'
        ? updatedPlane.source.offsetMm
        : null,
    ).toBe(40);
    await page.keyboard.press('Control+z');
    const docAfterUndo = await harness.readDocument();
    const undonePlane = docAfterUndo.nodes[planeNode.id];
    expect(
      undonePlane?.kind === 'plane' && undonePlane.source.kind === 'offset'
        ? undonePlane.source.offsetMm
        : null,
    ).toBe(25);

    await ensureOutlinerOpen();
    await page.getByTestId(`outliner-more-${pointNode.id}`).click();
    await page.getByTestId(`outliner-edit-${pointNode.id}`).click();
    await expect(page.getByTestId('construct-editing-badge')).toBeVisible();
    await page.getByTestId('add-point-z').fill('33');
    await page.getByTestId('add-point-apply').click();
    await expect(page.getByTestId('add-point-panel')).toHaveCount(0);
    const docAfterPt = await harness.readDocument();
    const updatedPt = docAfterPt.nodes[pointNode.id];
    expect(updatedPt?.kind === 'point' ? updatedPt.positionMm.z : null).toBe(33);
    await page.screenshot({ path: testInfo.outputPath('all-features-modifiable-desktop.png') });
  });

  test('inner-screen: edit context toggle renders >= 44 px touch targets without horizontal overflow', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(150_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await seedBox(page, testInfo);

    const extrude1 = componentFeatures(await harness.readDocument())[0];
    if (!extrude1) throw new Error('Expected Extrude 1');
    await page.getByTestId('rail-features').click();
    await page.getByTestId(`timeline-edit-${extrude1.id}`).click();
    await expect(page.getByTestId('edit-preview-mode-toggle')).toBeVisible();

    const preBox = await page.getByTestId('edit-preview-pre').boundingBox();
    const fullBox = await page.getByTestId('edit-preview-full').boundingBox();
    expect(preBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(fullBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    await page.screenshot({ path: testInfo.outputPath('all-features-modifiable-inner.png') });
  });
});
