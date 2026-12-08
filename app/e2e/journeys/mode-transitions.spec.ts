import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return [];
  return comp.childIds.filter((id) => doc.nodes[id]?.kind === kind);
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

test.describe('mode transitions: auto-hide and ghost on unhide', () => {
  test('Part hides sketches, Sketch hides bodies, the Outliner eye ghosts them, switching resets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });
    await drawAndExtrude(page, driver);
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    const doc = await harness.readDocument();
    const sketchId = childIds(doc, 'sketch')[0] ?? '';
    const bodyId = childIds(doc, 'body')[0] ?? '';
    expect(sketchId).not.toBe('');
    expect(bodyId).not.toBe('');
    const vis = (id: string) => page.getByTestId(`outliner-vis-${id}`);
    const tag = (id: string) => page.getByTestId(`outliner-tag-${id}`);

    // Part: the sketch is auto-hidden (eye off, tag), the body is drawn normally.
    await expect(tag(sketchId)).toHaveText('auto-hidden');
    await expect(vis(sketchId)).toHaveAttribute('aria-label', 'Show');
    await expect(tag(bodyId)).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');
    await page.screenshot({ path: testInfo.outputPath('mt-part-auto-hidden.png') });

    // Eye on: the sketch is drawn ghosted; the document is untouched (no flag change, no undo step).
    const docBefore = await harness.readDocument();
    await vis(sketchId).click();
    await expect(tag(sketchId)).toHaveText('ghosted');
    await expect(vis(sketchId)).toHaveAttribute('aria-label', 'Hide');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '4');
    expect(await harness.readDocument()).toEqual(docBefore);
    await page.screenshot({ path: testInfo.outputPath('mt-part-sketch-ghosted.png') });

    // Eye off again auto-hides it.
    await vis(sketchId).click();
    await expect(tag(sketchId)).toHaveText('auto-hidden');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');

    // Sketch mode: the body is auto-hidden and not drawn.
    await vis(sketchId).click();
    await expect(tag(sketchId)).toHaveText('ghosted');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(tag(bodyId)).toHaveText('auto-hidden');
    await expect(vis(bodyId)).toHaveAttribute('aria-label', 'Show');
    await expect(tag(sketchId)).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-solid-count', '0');

    // Eye on: the body is ghosted (drawn faint), not picked, visible once the view is orbited.
    await vis(bodyId).click();
    await expect(tag(bodyId)).toHaveText('ghosted');
    await expect(canvas).toHaveAttribute('data-solid-count', '1');
    await expect(canvas).toHaveAttribute('data-ghost-solids', '1');
    await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    await page.screenshot({ path: testInfo.outputPath('mt-sketch-body-ghosted.png') });

    // Back to Part, then Sketch again: every ghost is reset to auto-hidden.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(tag(sketchId)).toHaveText('auto-hidden');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(tag(bodyId)).toHaveText('auto-hidden');
    await expect(canvas).toHaveAttribute('data-ghost-solids', '0');
    await expect(canvas).toHaveAttribute('data-solid-count', '0');
  });

  test('face-on 2D Sketch draws non-blocking SVG ghost outlines when body eye is on, swaps to 3D on orbit', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });
      await drawAndExtrude(page, driver);
      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });

      const bodyId = childIds(await harness.readDocument(), 'body')[0] ?? '';
      expect(bodyId).not.toBe('');

      // Open a new Sketch 2 on XY (face-on 2D canvas showing).
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      // Initially auto-hidden: zero 2D flat ghost paths.
      const flatPaths = page.locator('[data-testid="sketch-svg"] path[data-ghost-flat="true"]');
      await expect(flatPaths).toHaveCount(0);

      // Turn body eye on in Outliner -> exactly one 2D flat ghost path appears.
      await page.getByTestId('rail-pull-right').click();
      await expect(page.getByTestId('outliner-panel')).toBeVisible();
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(page.getByTestId(`outliner-tag-${bodyId}`)).toHaveText('ghosted');
      await expect(flatPaths).toHaveCount(1);
      await expect(page.getByTestId('ghost-flat-layer')).toHaveCSS('pointer-events', 'none');

      // Drawing click still lands on Sketch 2 through the non-interactive ghost outline.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 20, dy: 20 });
      await driver.tap({ dx: 100, dy: -20 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-select').click();

      const docAfterDraw = await harness.readDocument();
      const activeSk = docAfterDraw.activeSketchId
        ? docAfterDraw.nodes[docAfterDraw.activeSketchId]
        : null;
      expect(activeSk?.kind).toBe('sketch');
      if (activeSk?.kind === 'sketch') {
        expect(Object.values(activeSk.entities).filter((e) => e.kind === 'line')).toHaveLength(1);
      }

      // Close Outliner or keep visible beside mt-16; capture 1280x720 built UI screenshot.
      const shotPath = testInfo.outputPath('mt-16-sketch-face-on-ghost-built.png');
      await page.screenshot({ path: shotPath });
      await testInfo.attach('mt-16-sketch-face-on-ghost-built.png', {
        path: shotPath,
        contentType: 'image/png',
      });

      // Project (Shift+P) still picks the ghosted body edges with flat ghost active.
      await page.keyboard.press('Shift+P');
      await expect(page.getByTestId('project-panel')).toBeVisible();
      await page.getByTestId('project-pick-body').click();
      await driver.tap({ dx: 60, dy: -40 });
      await expect(page.getByTestId('project-panel')).toContainText('1 body');
      await page.getByTestId('project-cancel').click();

      // Orbiting away hides SketchCanvas and swaps to the 3D ghost solid.
      await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('sketch-svg')).toHaveClass(/sketch-svg--hidden/);
      await expect(canvas).toHaveAttribute('data-ghost-solids', '1');

      // Snapping back to face-on restores the 2D flat ghost; turning body eye off removes it.
      await page.getByTestId('outliner-close').click();
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(flatPaths).toHaveCount(1);

      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(page.getByTestId(`outliner-tag-${bodyId}`)).toHaveText('auto-hidden');
      await expect(flatPaths).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('touch smoke: eye on shows one 2D flat ghost path in face-on Sketch mode', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen-touch smoke test.');
    test.setTimeout(600_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: KERNEL_WAIT_MS,
      });
      await drawAndExtrude(page, driver);
      const canvas = page.getByTestId('world-view-canvas');
      await expect(canvas).toHaveAttribute('data-solid-count', '1', { timeout: 60_000 });

      const bodyId = childIds(await harness.readDocument(), 'body')[0] ?? '';
      expect(bodyId).not.toBe('');

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      const flatPaths = page.locator('[data-testid="sketch-svg"] path[data-ghost-flat="true"]');
      await expect(flatPaths).toHaveCount(0);

      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(flatPaths).toHaveCount(1);

      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(flatPaths).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });
});
