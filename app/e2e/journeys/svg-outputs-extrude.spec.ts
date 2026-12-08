import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient } from '../drivers';

const EXPECTED_VOLUME_MM3 = (60 * 36 - 2 * Math.PI * 25) * 10;

test.describe('SVG outputs step 2: SVG to extrude', () => {
  test('imports plate with two holes and an open path, opens Extrude with regions picked, toggles Pick/All closed, applies and undoes in one step', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only journey.');
    test.setTimeout(180_000);

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('svg-open-input').setInputFiles('e2e/fixtures/plate-holes-open.svg');
    const dialog = page.getByTestId('svg-import-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('svg-import-apply').click();
    await expect(dialog).toHaveCount(0);

    const report = page.getByTestId('svg-import-report');
    await expect(report).toBeVisible();
    await expect(page.getByTestId('svg-report-left-out')).toHaveText('1 open path');
    const extrudeBtn = page.getByTestId('svg-report-extrude');
    await expect(extrudeBtn).toBeVisible();
    await expect(page.getByTestId('svg-report-copy')).toBeVisible();

    await extrudeBtn.click();
    await expect(report).toHaveCount(0);

    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: 120_000,
    });
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await expect(page.getByTestId('extrude-header-subtitle')).toHaveText(
      'Sketch 1 · 1 region (2 holes) · from plate-holes-open.svg',
    );
    await expect(page.getByTestId('extrude-regions-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('extrude-regions-pick')).toHaveAttribute('aria-pressed', 'false');

    const regionPaths = page.locator('[data-testid^="extrude-region-"]');
    await expect(regionPaths).toHaveCount(1);
    const regionPath = regionPaths.first();
    await expect(regionPath).toHaveAttribute('data-picked', 'true');
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview',
      'add',
      {
        timeout: 60_000,
      },
    );

    // The tool ghost covers the picked region only (the 60 x 36 mm plate).
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview-extent',
      /^(59\.9|60\.0|60\.1)x(35\.9|36\.0|36\.1)$/,
      { timeout: 60_000 },
    );

    const shot = testInfo.outputPath('svg-out-04-built.png');
    await page.screenshot({ path: shot });
    await testInfo.attach('svg-out-04-built.png', { path: shot, contentType: 'image/png' });

    await page.getByTestId('extrude-regions-pick').click();
    await expect(page.getByTestId('extrude-regions-pick')).toHaveAttribute('aria-pressed', 'true');

    const box = await regionPath.boundingBox();
    if (!box) throw new Error('Expected region bounding box');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(regionPath).toHaveAttribute('data-picked', 'false');
    await expect(page.getByTestId('extrude-header-subtitle')).toHaveText(
      'Sketch 1 · 0 regions (0 holes) · from plate-holes-open.svg',
    );
    await expect(page.getByTestId('extrude-apply')).toBeDisabled();
    // Nothing picked: no tool ghost at all.
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute(
      'data-tool-preview-extent',
      '',
    );

    await page.getByTestId('extrude-regions-all').click();
    await expect(page.getByTestId('extrude-regions-all')).toHaveAttribute('aria-pressed', 'true');
    await expect(regionPath).toHaveAttribute('data-picked', 'true');
    await expect(page.getByTestId('extrude-header-subtitle')).toHaveText(
      'Sketch 1 · 1 region (2 holes) · from plate-holes-open.svg',
    );
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();

    await page.getByTestId('extrude-distance').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    await expect
      .poll(
        async () => {
          const doc = await harness.readDocument();
          const comp = doc.nodes[doc.activeComponentId];
          const features = comp?.kind === 'component' ? comp.features : [];
          const bodies = Object.values(doc.nodes).filter((n) => n.kind === 'body');
          const model = (await harness.readHarnessState()).model;
          const shape = model?.shapes[0];
          if (features.length !== 1 || bodies.length !== 1 || model?.status !== 'ok' || !shape) {
            return false;
          }
          return (
            features[0]?.kind === 'extrude' &&
            Math.abs(shape.volumeMm3 - EXPECTED_VOLUME_MM3) <= EXPECTED_VOLUME_MM3 * 0.01
          );
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '1');

    // One Ctrl+Z undoes the Extrude feature.
    await page.keyboard.press('Control+z');

    await expect
      .poll(
        async () => {
          const doc = await harness.readDocument();
          const comp = doc.nodes[doc.activeComponentId];
          const features = comp?.kind === 'component' ? comp.features : [];
          const bodies = Object.values(doc.nodes).filter((n) => n.kind === 'body');
          return features.length === 0 && bodies.length === 0;
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '0', {
      timeout: 60_000,
    });

    const docAfterUndo = await harness.readDocument();
    const sketch = Object.values(docAfterUndo.nodes).find((n) => n.kind === 'sketch');
    expect(sketch?.kind).toBe('sketch');
    if (sketch?.kind === 'sketch') {
      const curves = Object.values(sketch.entities).filter((e) => e.kind !== 'point');
      expect(curves).toHaveLength(8);
    }
  });
});
