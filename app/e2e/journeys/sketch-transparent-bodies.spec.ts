import { expect, test, type Page } from '@playwright/test';
import type { ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

function firstBodyId(doc: ProjectDocument): string {
  const comp = doc.nodes[doc.activeComponentId];
  if (comp?.kind !== 'component') return '';
  return comp.childIds.find((id) => doc.nodes[id]?.kind === 'body') ?? '';
}

async function seedExtrudeAndLBracket(page: Page, driver: InputDriver): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -70, dy: 50 });
  await driver.tap({ dx: 20, dy: -20 });
  await page.getByTestId('tool-popup-apply').click();

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1', {
    timeout: 60_000,
  });

  // Also generate a Parametric L-Bracket (parametric bodies have bodyId === undefined until hidden).
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await page.getByTestId('param-addon-card-l-bracket').click();
  await page.getByTestId('param-addon-configure').click();
  await page.getByTestId('param-addon-generate').click();
  await expect(page.getByTestId('param-addon-panel')).toHaveCount(0, { timeout: 60_000 });
  await expect
    .poll(
      async () =>
        Number(
          (await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')) ?? '0',
        ),
      { timeout: 60_000 },
    )
    .toBeGreaterThanOrEqual(2);
}

test.describe('Sketch mode keeps 3D bodies semi-transparent instead of disappearing', () => {
  test('extruded + parametric bodies remain visible as semi-transparent ghosts across Sketch 3D & 2D, respect Outliner hide, and restore opaque in Part', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse' && testInfo.project.name !== 'inner-screen-touch',
      'Runs on desktop-mouse and inner-screen-touch.',
    );
    test.setTimeout(240_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await seedExtrudeAndLBracket(page, driver);

      const canvas = page.getByTestId('world-view-canvas');
      const partCount = Number((await canvas.getAttribute('data-solid-count')) ?? '0');
      expect(partCount).toBeGreaterThanOrEqual(2);
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveAttribute('data-ghost-solids', '0');

      // 1. Switch to Sketch mode via mode switcher -> all bodies stay visible & semi-transparent (30% ghost).
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveAttribute('data-solid-count', String(partCount));
      await expect(canvas).toHaveAttribute('data-ghost-solids', String(partCount));

      // 2. Start a face-on 2D sketch -> WebGL canvas STILL stays visible underneath SVG sketch canvas.
      await page.getByTestId('rail-new-sketch').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('sketch-svg')).toBeVisible();
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveAttribute('data-solid-count', String(partCount));
      await expect(canvas).toHaveAttribute('data-ghost-solids', String(partCount));

      // Drawing across the ghosted body still lands on the active 2D sketch plane (non-blocking).
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -30, dy: 20 });
      await driver.tap({ dx: 60, dy: -10 });
      await page.getByTestId('tool-popup-apply').click();
      const afterDraw = await harness.readDocument();
      const activeSk = afterDraw.activeSketchId ? afterDraw.nodes[afterDraw.activeSketchId] : null;
      expect(activeSk?.kind).toBe('sketch');
      if (activeSk?.kind === 'sketch') {
        expect(Object.values(activeSk.entities).filter((e) => e.kind === 'line')).toHaveLength(1);
      }

      // 3. Respects Outliner explicit hide/show in Sketch mode.
      const bodyId = firstBodyId(afterDraw);
      expect(bodyId).not.toBe('');
      await page.getByTestId('rail-pull-right').click();
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(canvas).toHaveAttribute('data-solid-count', String(partCount - 1));
      await expect(canvas).toHaveAttribute('data-ghost-solids', String(partCount - 1));
      await page.getByTestId(`outliner-vis-${bodyId}`).click();
      await expect(canvas).toHaveAttribute('data-solid-count', String(partCount));
      await expect(canvas).toHaveAttribute('data-ghost-solids', String(partCount));
      await page.getByTestId('outliner-close').click();

      // 4. Switching back to Part mode cleanly restores normal opaque bodies.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(canvas).toBeVisible();
      await expect(canvas).toHaveAttribute('data-solid-count', String(partCount));
      await expect(canvas).toHaveAttribute('data-ghost-solids', '0');
    } finally {
      await driver.dispose();
    }
  });
});
