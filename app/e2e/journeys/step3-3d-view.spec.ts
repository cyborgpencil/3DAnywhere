import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

async function drawAppliedRectangle(
  page: Page,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await expect(page.getByTestId('rail-extrude')).toBeVisible();
}

test.describe('step 3 3D view journey', () => {
  test('draws on XY, orbits into 3D via the cube, stays editable, and looks back to Sketch', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');
      await expect(page.getByTestId('view-status')).toContainText('Top');
      await expect(page.getByTestId('view-cube-corner-iso-ne')).toBeVisible();

      await drawAppliedRectangle(page, driver);
      const afterDraw = await harness.readDocument();
      const sketchId = afterDraw.activeSketchId;
      expect(sketchId).toBeTruthy();
      const sketch = afterDraw.nodes[sketchId ?? ''];
      expect(sketch?.kind).toBe('sketch');
      const entityCount = sketch?.kind === 'sketch' ? Object.keys(sketch.entities).length : 0;
      expect(entityCount).toBeGreaterThan(0);

      await page.getByTestId('view-cube-corner-iso-ne').click();
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
      await expect(page.getByTestId('sketch-svg')).toHaveAttribute('aria-hidden', 'true');

      const in3d = await harness.readDocument();
      expect(in3d.activeSketchId).toBe(sketchId);
      const still = in3d.nodes[sketchId ?? ''];
      expect(still?.kind === 'sketch' ? Object.keys(still.entities).length : 0).toBe(entityCount);

      await page.getByTestId('view-cube-look-at').click();
      await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');
      await expect(page.getByTestId('view-status')).toContainText('Top');
      await expect(page.getByTestId('sketch-svg')).toHaveAttribute('aria-hidden', 'false');
      await expect(page.getByTestId('rail-extrude')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });

  test('Finish sketch then New sketch on XZ looks at the XZ plane', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await expect(page.getByTestId('rail-finish-sketch')).toBeEnabled();
      await page.getByTestId('rail-finish-sketch').click();
      await expect(page.getByTestId('rail-new-sketch')).toBeVisible();
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      const finished = await harness.readDocument();
      expect(finished.activeSketchId).toBeNull();

      await page.getByTestId('rail-new-sketch').click();
      await expect(page.getByTestId('new-sketch-panel')).toBeVisible();
      await page.getByTestId('new-sketch-plane-xz').click();
      await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
      await expect(page.getByTestId('mode-menu-button')).toContainText('SKETCH');
      const next = await harness.readDocument();
      expect(next.activeSketchId).toBeTruthy();
      const sk = next.nodes[next.activeSketchId ?? ''];
      expect(sk?.kind).toBe('sketch');
      if (sk?.kind === 'sketch') {
        const plane = next.nodes[sk.planeId];
        expect(
          plane?.kind === 'plane' && plane.source.kind === 'base' ? plane.source.plane : null,
        ).toBe('XZ');
      }
    } finally {
      await driver.dispose();
    }
  });
});
