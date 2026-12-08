import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient } from '../drivers';

test.describe('wider SVG import', () => {
  test('imports logo-wider.svg with Found summary, Auto default, report counts, selection, and single-step undo', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Wider SVG import is desktop-only.');

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.waitForSolverReady();
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('svg-open-input').setInputFiles('e2e/fixtures/logo-wider.svg');

    const dialog = page.getByTestId('svg-import-dialog');
    await expect(dialog).toBeVisible();

    const found = page.getByTestId('svg-import-found');
    await expect(found).toContainText('1 path');
    await expect(found).toContainText('1 circle');
    await expect(found).toContainText('1 ellipse');
    await expect(found).toContainText('1 polygon');
    await expect(found).toContainText('1 <use> copy');
    await expect(found).toContainText('(expanded)');
    await expect(found).toContainText('1 clipPath');
    await expect(found).toContainText('1 text');
    await expect(found).toContainText('(skipped)');

    await expect(page.getByTestId('svg-curves-auto')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('svg-ellipses-ellipse')).toBeEnabled();
    await expect(page.getByTestId('svg-ellipses-spline')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('svg-use-expand')).toHaveAttribute('aria-pressed', 'true');

    await page.screenshot({ path: testInfo.outputPath('svg-wider-import-01.png') });

    await page.getByTestId('svg-import-apply').click();
    await expect(dialog).toHaveCount(0);

    const report = page.getByTestId('svg-import-report');
    await expect(report).toBeVisible();
    await expect(page.getByTestId('svg-report-title')).toHaveText('Imported 12 entities');
    await expect(page.getByTestId('svg-report-file')).toHaveText('logo-wider.svg');
    await expect(page.getByTestId('svg-report-basic')).toHaveText('7 · 1 · 2');
    await expect(page.getByTestId('svg-report-curves')).toHaveText('2 · 0');
    await expect(page.getByTestId('svg-report-skipped')).toContainText('1 clipPath · 1 text');
    await expect(page.getByTestId('svg-report-not-read')).toHaveText('1 stylesheet transform');

    await expect
      .poll(async () => (await harness.readHarnessState()).sketchSelection?.entityIds.length ?? 0)
      .toBe(12);

    const doc = await harness.readDocument();
    const sketch = doc.nodes[doc.activeSketchId ?? ''];
    expect(sketch?.kind).toBe('sketch');
    if (sketch?.kind === 'sketch') {
      const selectedIds = (await harness.readHarnessState()).sketchSelection?.entityIds ?? [];
      expect(selectedIds).toHaveLength(12);
      for (const id of selectedIds) {
        expect(sketch.entities[id]).toBeDefined();
      }
      const splines = Object.values(sketch.entities).filter((e) => e.kind === 'spline');
      expect(splines).toHaveLength(2);
    }

    await expect(page.getByTestId('sketch-svg').locator('[data-entity-kind="spline"]')).toHaveCount(
      2,
    );

    await page.screenshot({ path: testInfo.outputPath('svg-wider-import-02.png') });

    await page.keyboard.press('Escape');
    await expect(report).toHaveCount(0);
    expect((await harness.readHarnessState()).sketchSelection?.entityIds).toHaveLength(12);

    await page.keyboard.press('Control+z');
    await expect
      .poll(async () => {
        const afterUndo = await harness.readDocument();
        const sk = afterUndo.nodes[afterUndo.activeSketchId ?? ''];
        return sk?.kind === 'sketch' ? Object.keys(sk.entities).length : -1;
      })
      .toBe(0);

    // Re-import with Ellipses: Ellipse enabled -> emits a native SketchEllipseEntity.
    await page.getByTestId('svg-open-input').setInputFiles('e2e/fixtures/logo-wider.svg');
    await expect(dialog).toBeVisible();
    await page.getByTestId('svg-ellipses-ellipse').click();
    await page.getByTestId('svg-import-apply').click();
    await expect(page.getByTestId('svg-report-curves')).toHaveText('1 · 1');
    const ellipseDoc = await harness.readDocument();
    const ellipseSk = ellipseDoc.nodes[ellipseDoc.activeSketchId ?? ''];
    expect(ellipseSk?.kind).toBe('sketch');
    if (ellipseSk?.kind === 'sketch') {
      const ellipses = Object.values(ellipseSk.entities).filter((e) => e.kind === 'ellipse');
      expect(ellipses).toHaveLength(1);
    }
  });
});
