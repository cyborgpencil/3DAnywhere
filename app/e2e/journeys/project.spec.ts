import { expect, test, type Page } from '@playwright/test';
import {
  collectComponentAnd2DSketchIds,
  type ProjectDocument,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
} from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, type InputDriver } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';

const KERNEL_WAIT_MS = 480_000;
// The extruded rectangle spans dx 0..120, dy -80..0 from the canvas centre.
const BODY_CENTER = { dx: 60, dy: -40 } as const;

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
  if (kind === 'sketch') {
    const allowed = new Set(collectComponentAnd2DSketchIds(doc));
    return Object.keys(doc.nodes).filter((id) => allowed.has(id));
  }
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === kind);
}

function linesOf(sketch: SketchNode): SketchLineEntity[] {
  return Object.values(sketch.entities).filter(
    (e: SketchEntity): e is SketchLineEntity => e.kind === 'line',
  );
}

function lastSketch(doc: ProjectDocument): SketchNode {
  const id = childIds(doc, 'sketch').at(-1) ?? '';
  const node = doc.nodes[id];
  if (node?.kind !== 'sketch') throw new Error('No sketch in the document.');
  return node;
}

async function drawAndExtrude(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

/** A new sketch on `plane` with the extruded body ghosted (its Outliner eye on). */
async function newSketchOverGhostBody(page: Page, driver: InputDriver, plane: 'xy' | 'xz' = 'xy') {
  await gotoApp(page);
  const harness = createHarnessClient(page);
  await harness.waitForSolverReady();
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await drawAndExtrude(page, driver);
  const canvas = page.getByTestId('world-view-canvas');
  await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId(`new-sketch-plane-${plane}`).click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-ghost-solids', '1');
  return harness;
}

async function firstLinkedLineScreenCoords(page: Page, verticalOnly = false) {
  const svg = page.getByTestId('sketch-svg');
  const svgBox = await svg.boundingBox();
  if (!svgBox) throw new Error('Missing sketch-svg bounding box');
  const lines = page.locator('g[data-reference="true"][data-entity-kind="line"] line');
  const count = await lines.count();
  for (let i = 0; i < count; i += 1) {
    const ln = lines.nth(i);
    const x1 = Number(await ln.getAttribute('x1'));
    const y1 = Number(await ln.getAttribute('y1'));
    const x2 = Number(await ln.getAttribute('x2'));
    const y2 = Number(await ln.getAttribute('y2'));
    if (verticalOnly && (Math.abs(x1 - x2) >= 2 || Math.abs(y1 - y2) <= 10)) continue;
    return {
      midX: svgBox.x + (x1 + x2) / 2,
      midY: svgBox.y + (y1 + y2) / 2,
      endX: svgBox.x + x2,
      endY: svgBox.y + y2,
    };
  }
  throw new Error('Matching linked line not found in sketch-svg');
}

test.describe('Project / Copy (frames mt-04, mt-05)', () => {
  test('mouse: Shift+P picks a ghosted body, shows the flat preview, OK links it, Undo removes it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = await newSketchOverGhostBody(page, driver);
    const sketchBefore = lastSketch(await harness.readDocument());

    await page.keyboard.press('Shift+P');
    await expect(page.getByTestId('project-panel')).toBeVisible();
    await expect(page.getByTestId('status-pill')).toContainText('Project');
    await expect(page.getByTestId('project-summary')).toContainText('Click ghosted body edges');
    await expect(page.getByTestId('project-apply')).toBeDisabled();

    // Body pick: one click takes every edge; the vertical ones stand square to the plane.
    await page.getByTestId('project-pick-body').click();
    const at = await resolveCanvasPoint(page, BODY_CENTER);
    await page.mouse.click(at.x, at.y);
    await expect(page.getByTestId('project-summary')).toContainText('1 body');
    await expect(page.getByTestId('project-overlay')).toHaveAttribute('data-segment-count', '4');
    await expect(page.getByTestId('project-note')).toContainText('square to the plane');
    await page.screenshot({ path: testInfo.outputPath('project-picked.png') });

    // OK links the four outline edges as locked reference lines: one undo step.
    await page.getByTestId('project-apply').click();
    await expect(page.getByTestId('project-panel')).toHaveCount(0);
    const sketch = lastSketch(await harness.readDocument());
    const lines = linesOf(sketch);
    expect(lines).toHaveLength(4);
    for (const line of lines) {
      expect(line.reference).toBe(true);
      expect(line.projectedFrom?.ref.featureId).toBeTruthy();
    }
    await page.screenshot({ path: testInfo.outputPath('project-linked.png') });
    await page.keyboard.press('Control+z');
    const undone = lastSketch(await harness.readDocument());
    expect(Object.keys(undone.entities)).toHaveLength(Object.keys(sketchBefore.entities).length);

    // Copy adds ordinary editable lines; Esc cancels a session without adding anything.
    await page.keyboard.press('Shift+P');
    await page.getByTestId('project-result-copy').click();
    await page.getByTestId('project-pick-body').click();
    await page.mouse.click(at.x, at.y);
    await page.getByTestId('project-apply').click();
    const copied = lastSketch(await harness.readDocument());
    const copiedLines = linesOf(copied);
    expect(copiedLines).toHaveLength(4);
    expect(copiedLines.every((e) => !e.reference)).toBe(true);
    await page.keyboard.press('Shift+P');
    await expect(page.getByTestId('project-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('project-panel')).toHaveCount(0);
  });

  test('mouse: Break link turns a linked line solid and draggable, ignores Extrude depth edits, and Undo restores it', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = await newSketchOverGhostBody(page, driver, 'xz');

    // Project the extruded body onto the XZ sketch plane with Link.
    await page.keyboard.press('Shift+P');
    await page.getByTestId('project-pick-body').click();
    const xzCenter = await resolveCanvasPoint(page, { dx: 60, dy: 20 });
    await page.mouse.click(xzCenter.x, xzCenter.y);
    await expect(page.getByTestId('project-overlay')).toHaveAttribute('data-segment-count', '4');
    await page.getByTestId('project-apply').click();
    await expect(page.getByTestId('project-panel')).toHaveCount(0);

    const refLines = page.locator('g[data-reference="true"][data-entity-kind="line"]');
    await expect(refLines).toHaveCount(4);

    // Select a vertical linked line, right-click to open the menu with Break link, and test keyboard nav.
    const target = await firstLinkedLineScreenCoords(page, true);
    await page.mouse.click(target.midX, target.midY);
    await page.mouse.click(target.midX, target.midY, { button: 'right' });
    const menu = page.getByTestId('canvas-context-menu');
    await expect(menu).toBeVisible();
    await expect(page.getByTestId('canvas-ctx-break-link')).toHaveText('Break link');
    await page.screenshot({ path: testInfo.outputPath('break-link-menu.png') });

    await expect(page.getByTestId('canvas-ctx-select-other')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('canvas-ctx-break-link')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('canvas-ctx-send-sketch')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('canvas-ctx-move')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('canvas-ctx-send-sketch')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('canvas-ctx-break-link')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // Re-open with right-click, move down to Break link, and apply via Enter.
    await page.mouse.click(target.midX, target.midY, { button: 'right' });
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('canvas-ctx-break-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('toast-bar')).toContainText(
      'Break link · 1 line is now ordinary',
    );
    await expect(refLines).toHaveCount(3);

    // Right-clicking the now-ordinary line hides Break link.
    await page.mouse.click(target.midX, target.midY, { button: 'right' });
    await expect(menu).toBeVisible();
    await expect(page.getByTestId('canvas-ctx-break-link')).toHaveCount(0);
    await page.keyboard.press('Escape');

    const afterBreak = lastSketch(await harness.readDocument());
    const brokenLine = linesOf(afterBreak).find((l) => !l.reference);
    if (!brokenLine) throw new Error('Expected broken ordinary line');
    const unbrokenLines = linesOf(afterBreak).filter((l) => l.reference === true);
    expect(unbrokenLines).toHaveLength(3);

    // Broken endpoint is now draggable; Undo restores the drag and then restores the link.
    const endBefore = afterBreak.entities[brokenLine.endPointId];
    if (endBefore?.kind !== 'point') throw new Error('Expected point');
    await page.mouse.click(target.endX, target.endY);
    await expect(page.getByTestId('selected-node-tag')).toBeVisible();
    await page.mouse.move(target.endX, target.endY);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(target.endX + 40, target.endY + 40, { steps: 10 });
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    await page.mouse.up({ button: 'left' });
    const afterDrag = lastSketch(await harness.readDocument());
    const endDragged = afterDrag.entities[brokenLine.endPointId];
    if (endDragged?.kind !== 'point') throw new Error('Expected dragged point');
    expect(
      Math.hypot(endDragged.xMm - endBefore.xMm, endDragged.yMm - endBefore.yMm),
    ).toBeGreaterThan(2);

    // Undo drag, then Undo Break link -> link returns, then Redo Break link.
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect(refLines).toHaveCount(4);
    await page.keyboard.press('Control+y');
    await expect(refLines).toHaveCount(3);

    // Change the source Extrude depth 10 -> 20 mm: unbroken linked line follows, broken stays at 10 mm.
    const docBeforeEdit = await harness.readDocument();
    const comp = docBeforeEdit.nodes[docBeforeEdit.activeComponentId];
    const extrudeId = comp?.kind === 'component' ? (comp.features[0]?.id ?? '') : '';
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-features').click();
    await expect(page.getByTestId('features-panel')).toBeVisible();
    await page.getByTestId(`timeline-edit-${extrudeId}`).click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-distance').click();
    await page.keyboard.type('20');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    // Return to Sketch 2 and confirm the unbroken linked lines follow depth 20 while broken stays at 10.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
    await page.getByTestId('bottom-ctx-action-0').click();
    await page.getByTestId('view-cube-face-front').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

    await expect
      .poll(async () => {
        const sk = lastSketch(await harness.readDocument());
        const unbrokenPtYs = linesOf(sk)
          .filter((l) => l.reference === true)
          .flatMap((l) => [sk.entities[l.startPointId], sk.entities[l.endPointId]])
          .map((e) => (e?.kind === 'point' ? Math.abs(e.yMm) : 0));
        return Math.max(...unbrokenPtYs);
      })
      .toBeCloseTo(20, 1);

    const finalSketch = lastSketch(await harness.readDocument());
    const finalBroken = linesOf(finalSketch).find((l) => l.id === brokenLine.id);
    if (!finalBroken) throw new Error('Missing broken line');
    const bp0 = finalSketch.entities[finalBroken.startPointId];
    const bp1 = finalSketch.entities[finalBroken.endPointId];
    if (bp0?.kind !== 'point' || bp1?.kind !== 'point') throw new Error('Missing broken points');
    expect(Math.max(Math.abs(bp0.yMm), Math.abs(bp1.yMm))).toBeCloseTo(10, 1);
  });

  test('touch: long-press on a linked line shows Break link inside the coarse menu', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    try {
      await newSketchOverGhostBody(page, driver, 'xy');
      // Close Outliner on the 752px inner screen so the ghost body and canvas are unobstructed.
      await page.getByTestId('outliner-close').click();
      await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

      await page.getByTestId('rail-project').click();
      await expect(page.getByTestId('project-panel')).toBeVisible();
      await page.getByTestId('project-pick-body').click();
      await driver.tap(BODY_CENTER);
      await page.getByTestId('project-apply').click();
      await expect(page.getByTestId('project-panel')).toHaveCount(0);

      const refLines = page.locator('g[data-reference="true"][data-entity-kind="line"]');
      await expect(refLines).toHaveCount(4);

      const target = await firstLinkedLineScreenCoords(page);
      const canvasBox = await page.getByTestId('app-canvas').boundingBox();
      if (!canvasBox) throw new Error('Missing app-canvas box');
      const offset = {
        dx: target.midX - Math.floor(canvasBox.x + canvasBox.width / 2),
        dy: target.midY - Math.floor(canvasBox.y + canvasBox.height / 2),
      };
      if (!driver.longPress) throw new Error('Touch driver missing longPress');
      await driver.longPress(offset, 520);

      const menu = page.getByTestId('canvas-context-menu');
      await expect(menu).toBeVisible();
      await expect(menu).toHaveAttribute('data-coarse', 'true');
      const breakBtn = page.getByTestId('canvas-ctx-break-link');
      await expect(breakBtn).toHaveText('Break link');
      const btnBox = await breakBtn.boundingBox();
      expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      await breakBtn.click();
      await expect(menu).toHaveCount(0);
      await expect(refLines).toHaveCount(3);
    } finally {
      await driver.dispose();
    }
  });

  test('mouse: planar face Project links tagged edges that follow depth edits, while curved face/edge copy with reason note', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(120_000);
    const driver = await createInputDriver(page, testInfo);
    const harness = await newSketchOverGhostBody(page, driver, 'xz');
    if (await page.getByTestId('outliner-panel').isVisible()) {
      await page.getByTestId('outliner-close').click();
    }
    await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

    // Pick Faces on the box's front planar face: links all 4 straight tagged edges cleanly.
    await page.keyboard.press('Shift+P');
    await expect(page.getByTestId('project-panel')).toBeVisible();
    await page.getByTestId('project-pick-faces').click();
    const xzCenter = await resolveCanvasPoint(page, { dx: 60, dy: 20 });
    await page.mouse.click(xzCenter.x, xzCenter.y);
    await expect(page.getByTestId('project-summary')).toContainText('1 face');
    await expect(page.getByTestId('project-summary')).toContainText('4 linked');
    await expect(page.getByTestId('project-note')).toHaveCount(0);
    await expect(page.getByTestId('project-overlay')).toHaveAttribute('data-segment-count', '4');
    await page.screenshot({ path: testInfo.outputPath('mt-04-faces-link-built.png') });

    await page.getByTestId('project-apply').click();
    await expect(page.getByTestId('project-panel')).toHaveCount(0);
    const refLines = page.locator('g[data-reference="true"][data-entity-kind="line"]');
    await expect(refLines).toHaveCount(4);

    // Edit Extrude 1 depth 10 -> 20 mm and verify the planar-face linked lines follow to 20 mm.
    const docBeforeEdit = await harness.readDocument();
    const comp = docBeforeEdit.nodes[docBeforeEdit.activeComponentId];
    const extrudeId = comp?.kind === 'component' ? (comp.features[0]?.id ?? '') : '';
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-features').click();
    await expect(page.getByTestId('features-panel')).toBeVisible();
    await page.getByTestId(`timeline-edit-${extrudeId}`).click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-distance').click();
    await page.keyboard.type('20');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
    await page.getByTestId('bottom-ctx-action-0').click();
    await page.getByTestId('view-cube-face-front').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    await expect
      .poll(async () => {
        const sk = lastSketch(await harness.readDocument());
        const ptYs = linesOf(sk)
          .filter((l) => l.reference === true)
          .flatMap((l) => [sk.entities[l.startPointId], sk.entities[l.endPointId]])
          .map((e) => (e?.kind === 'point' ? Math.abs(e.yMm) : 0));
        return Math.max(...ptYs);
      })
      .toBeCloseTo(20, 1);
    await page.screenshot({ path: testInfo.outputPath('mt-05-faces-linked-built.png') });

    // Create a second cylinder body (circle on XY extruded New) to test curved face/edge Copy fallback.
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await page.getByTestId('rail-tool-sketch.circle').click();
    await expect(page.getByTestId('tool-popup')).toBeVisible();
    await driver.tap({ dx: -120, dy: -40 });
    await driver.tap({ dx: -60, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await page.getByTestId('extrude-op-new').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '2', {
      timeout: 60_000,
    });

    // Open an XZ sketch, hide the first box body so only the cylinder shows, and pick its curved cylindrical face in Faces mode.
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xz').click();
    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    const boxBodyId = childIds(await harness.readDocument(), 'body')[0] ?? '';
    await page.getByTestId(`outliner-vis-${boxBodyId}`).click();
    await page.getByTestId('outliner-close').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-ghost-solids', '1');

    await page.keyboard.press('Shift+P');
    await page.getByTestId('project-pick-faces').click();
    const cylSideAt = await resolveCanvasPoint(page, { dx: -120, dy: 20 });
    await page.mouse.click(cylSideAt.x, cylSideAt.y);
    await expect(page.getByTestId('project-summary')).toContainText('copied');
    await expect(page.getByTestId('project-note')).toContainText(
      'curved face copied (non-planar faces have no stable tag)',
    );
    await page.screenshot({ path: testInfo.outputPath('mt-17-curved-face-copy-built.png') });

    // Switch to Body pick on the cylinder -> curved edges copied with untagged curved reason note.
    await page.getByTestId('project-pick-body').click();
    await page.mouse.click(cylSideAt.x, cylSideAt.y);
    await expect(page.getByTestId('project-summary')).toContainText('copied');
    await expect(page.getByTestId('project-note')).toContainText(
      'curved kernel faces are untagged',
    );
    await page.getByTestId('project-apply').click();
    await expect(page.getByTestId('project-panel')).toHaveCount(0);
    const afterCylCopy = lastSketch(await harness.readDocument());
    expect(linesOf(afterCylCopy).some((l) => !l.reference)).toBe(true);
  });

  test('touch: Faces pick in Project shows linked count inside ProjectPanel', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(600_000);
    const driver = await createInputDriver(page, testInfo);
    try {
      await newSketchOverGhostBody(page, driver, 'xz');
      if (await page.getByTestId('outliner-panel').isVisible()) {
        await page.getByTestId('outliner-close').click();
      }
      await expect(page.getByTestId('outliner-panel')).toHaveCount(0);

      await page.getByTestId('rail-project').click();
      await expect(page.getByTestId('project-panel')).toBeVisible();
      await page.getByTestId('project-pick-faces').click();
      await driver.tap({ dx: 60, dy: 20 });
      await expect(page.getByTestId('project-summary')).toContainText('1 face');
      await expect(page.getByTestId('project-summary')).toContainText('4 linked');
      await page.getByTestId('project-apply').click();
      await expect(page.locator('g[data-reference="true"][data-entity-kind="line"]')).toHaveCount(
        4,
      );
    } finally {
      await driver.dispose();
    }
  });
});
