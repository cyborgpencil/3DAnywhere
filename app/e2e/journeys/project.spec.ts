import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument, SketchEntity, SketchLineEntity, SketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver, type InputDriver } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';

const KERNEL_WAIT_MS = 480_000;
// The extruded rectangle spans dx 0..120, dy -80..0 from the canvas centre.
const BODY_CENTER = { dx: 60, dy: -40 } as const;

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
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
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

/** A new sketch on XY with the extruded body ghosted (its Outliner eye on). */
async function newSketchOverGhostBody(page: Page, driver: InputDriver) {
  await page.goto('/');
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await drawAndExtrude(page, driver);
  const canvas = page.getByTestId('world-view-canvas');
  await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId('new-sketch-plane-xy').click();
  await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
  await page.getByTestId('rail-pull-right').click();
  await expect(page.getByTestId('outliner-panel')).toBeVisible();
  const bodyId = childIds(await harness.readDocument(), 'body')[0] ?? '';
  await page.getByTestId(`outliner-vis-${bodyId}`).click();
  await expect(canvas).toHaveAttribute('data-ghost-solids', '1');
  return harness;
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
});
