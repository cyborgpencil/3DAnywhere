import { expect, test, type Page } from '@playwright/test';
import { collectComponentAnd2DSketchIds, find2DFolder, type ProjectDocument } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function childIds(doc: ProjectDocument, kind: 'sketch' | 'body'): string[] {
  if (kind === 'sketch') {
    const allowed = new Set(collectComponentAnd2DSketchIds(doc));
    return Object.keys(doc.nodes).filter((id) => allowed.has(id));
  }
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
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

test.describe('mode transitions: unified visibility (Fix C) and consumed sketch hide (Item 4)', () => {
  test('unconsumed sketches stay visible across mode switches, Extrude hides consumed sketch, Outliner parent override & Show all work', async ({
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

    // Create a second unconsumed sketch (rectangle).
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy').click();
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -80, dy: -40 });
    await driver.tap({ dx: -20, dy: 20 });
    await page.getByTestId('tool-popup-apply').click();

    // Switch back to Part: unconsumed Sketch 2 stays visible while consumed Sketch 1 is hidden (Item 4).
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const doc = await harness.readDocument();
    const sketches = childIds(doc, 'sketch');
    const sketch1 = sketches[0] ?? '';
    const sketch2 = sketches[1] ?? '';
    const bodyId = childIds(doc, 'body')[0] ?? '';
    const compId = doc.activeComponentId;
    expect(sketch1).not.toBe('');
    expect(sketch2).not.toBe('');
    expect(bodyId).not.toBe('');

    const vis = (id: string) => page.getByTestId(`outliner-vis-${id}`);
    await expect(vis(sketch1)).toHaveAttribute('aria-label', 'Show');
    await expect(page.getByTestId(`outliner-status-${sketch1}`)).toHaveText('used · hidden');
    await expect(vis(sketch2)).toHaveAttribute('aria-label', 'Hide');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '4');

    // Mode switch round-trip preserves unconsumed Sketch 2 and visible Body 1 without auto-hiding.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(vis(bodyId)).toHaveAttribute('aria-label', 'Hide');
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(canvas).toHaveAttribute('data-ghost-lines', '4');

    // Fix C: Parent folder/component eyes override children (slashed eye + overridden badge) and Show all restores everything.
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    const folder2dId = find2DFolder(doc)?.id ?? compId;
    await vis(compId).click();
    await expect(vis(compId)).toHaveAttribute('aria-label', 'Show');
    await expect(canvas).toHaveAttribute('data-solid-count', '0');
    if (folder2dId !== compId) {
      await vis(folder2dId).click();
      await expect(vis(folder2dId)).toHaveAttribute('aria-label', 'Show');
    }
    await expect(vis(sketch2)).toHaveAttribute('data-hidden-by-parent', 'true');
    await expect(page.getByTestId(`outliner-status-${sketch2}`)).toHaveText('overridden');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '0');

    // Right-click menu offers Show / Hide and Show all.
    await page.getByTestId(`outliner-row-${compId}`).click({ button: 'right' });
    await expect(page.getByTestId(`outliner-menu-vis-${compId}`)).toHaveText('Show');
    await page.getByTestId(`outliner-menu-show-all-${compId}`).click();
    await expect(vis(sketch1)).toHaveAttribute('aria-label', 'Hide');
    await expect(vis(sketch2)).toHaveAttribute('aria-label', 'Hide');
    await expect(vis(bodyId)).toHaveAttribute('aria-label', 'Hide');
    await expect(canvas).toHaveAttribute('data-solid-count', '1');
    await expect(canvas).toHaveAttribute('data-ghost-lines', '8');
    await page.screenshot({ path: testInfo.outputPath('spb-03-unified-visibility.png') });
  });

  test('face-on 2D Sketch draws non-blocking SVG flat outlines when body is visible and respects Outliner eye', async ({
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

      // Open a new Sketch 2 on XY (face-on 2D canvas showing). Unified visibility shows flat outline automatically.
      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      const flatPaths = page.locator('[data-testid="sketch-svg"] path[data-ghost-flat="true"]');
      await expect(flatPaths).toHaveCount(1);
      await expect(page.getByTestId('ghost-flat-layer')).toHaveCSS('pointer-events', 'none');

      // Drawing click still lands on Sketch 2 through the non-interactive flat outline.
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

      // Project (Shift+P) picks the visible body edges with flat outline active.
      await page.keyboard.press('Shift+P');
      await expect(page.getByTestId('project-panel')).toBeVisible();
      await page.getByTestId('project-pick-body').click();
      await driver.tap({ dx: 60, dy: -40 });
      await expect(page.getByTestId('project-panel')).toContainText('1 body');
      await page.getByTestId('project-cancel').click();

      // Orbiting away hides SketchCanvas and draws the translucent 3D body.
      await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('sketch-svg')).toHaveClass(/sketch-svg--hidden/);
      await expect(canvas).toHaveAttribute('data-ghost-solids', '1');

      // Snapping back to face-on keeps the 2D flat outline; turning body eye off hides it cleanly.
      await page.getByTestId('view-cube-face-top').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(flatPaths).toHaveCount(1);

      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(page.getByTestId(`outliner-vis-${bodyId}`)).toHaveAttribute(
        'aria-label',
        'Show',
      );
      await expect(flatPaths).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('touch smoke: eye toggles visible 2D flat outline off and back on in face-on Sketch mode', async ({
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

      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      const flatPaths = page.locator('[data-testid="sketch-svg"] path[data-ghost-flat="true"]');
      await expect(flatPaths).toHaveCount(1);

      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(flatPaths).toHaveCount(0);

      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(flatPaths).toHaveCount(1);
    } finally {
      await driver.dispose();
    }
  });
});
