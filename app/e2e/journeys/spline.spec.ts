import { expect, test } from '@playwright/test';
import { addSketchEntityCommand } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_SPLINE_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const p1 = nextId();
  const p2 = nextId();
  const p3 = nextId();
  const p4 = nextId();
  const splineId = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: p1,
      kind: 'point',
      xMm: -30,
      yMm: -25,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p2,
      kind: 'point',
      xMm: -10,
      yMm: -15,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p3,
      kind: 'point',
      xMm: 10,
      yMm: -30,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p4,
      kind: 'point',
      xMm: 30,
      yMm: -15,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: splineId,
      kind: 'spline',
      controlPointIds: [p1, p2, p3, p4],
      curveMode: 'through',
      construction: false,
    }),
  ];
});

test.describe('sketch.spline journey and parity (S4)', () => {
  test('draws an open 4-point spline via rail-spline and matches across mouse, touch, and pen', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-spline').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-spline')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');

      // 4 px/mm screen coords in open lower/right area clear of ToolPopup on 752x835
      await driver.tap({ dx: -120, dy: 100 });
      await driver.tap({ dx: -40, dy: 60 });
      await driver.tap({ dx: 40, dy: 120 });
      await driver.tap({ dx: 120, dy: 60 });

      await page.getByTestId('tool-popup-apply').click();
      expect(await harness.readDocument()).toEqual(EXPECTED_SPLINE_DOC);
    } finally {
      await driver.dispose();
    }
  });

  test('supports S shortcut, Shapes flyout, Point 3 orange handles, Curvature, Control points, Closed Extrude, double-click & Undo/Redo on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop keyboard & dialog workflow.');
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Pressing S in Sketch mode activates Spline; Shapes flyout lists Spline (S).
      await page.keyboard.press('s');
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-spline')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toContainText('Spline');

      // Place 5 points matching sketch-tools-03-spline, then click Point 3 to show orange handles.
      await driver.tap({ dx: -140, dy: 20 });
      await driver.tap({ dx: -60, dy: -60 });
      await driver.tap({ dx: 40, dy: 40 });
      await driver.tap({ dx: 120, dy: -40 });
      await driver.tap({ dx: 200, dy: 0 });
      await driver.tap({ dx: 40, dy: 40 });

      await expect(page.getByTestId('popup-field-pointX')).toContainText('10.00');
      await expect(page.getByTestId('popup-field-pointY')).toContainText('-10.00');
      await expect(page.locator('[data-spline-handle="true"]')).toHaveCount(2);
      await page.screenshot({ path: testInfo.outputPath('s4-spline-desktop.png') });

      // Toggle Curvature Show, Control points mode, and Closed On -> creates closed profile & enables Extrude.
      await page.getByTestId('popup-option-curvature-show').click();
      await page.getByTestId('popup-option-curveMode-control').click();
      await page.getByTestId('popup-option-closed-on').click();
      await page.getByTestId('tool-popup-apply').click();

      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();

      // Switch back to Sketch mode: S key opens Shapes -> Spline, while double-click commits in one undo step.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-sketch').click();
      await expect(page.getByTestId('rail-spline')).toBeVisible();
      await page.getByTestId('rail-shapes').click();
      await expect(page.getByTestId('shapes-spline')).toBeVisible();
      await page.getByTestId('shapes-spline').click();

      await driver.tap({ dx: -80, dy: 80 });
      await driver.tap({ dx: 0, dy: 120 });
      const pt = await resolveCanvasPoint(page, { dx: 80, dy: 80 });
      await page.mouse.dblclick(pt.x, pt.y);

      const afterDbl = await harness.readDocument();
      const activeSk = afterDbl.nodes[afterDbl.activeSketchId ?? ''];
      if (activeSk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const splinesAfter = Object.values(activeSk.entities).filter((e) => e.kind === 'spline');
      expect(splinesAfter).toHaveLength(2);

      // Ctrl+Z reverses the whole double-clicked spline in one transaction; Ctrl+Y restores it.
      await page.keyboard.press('Control+z');
      const afterUndo = await harness.readDocument();
      const skUndo = afterUndo.nodes[afterUndo.activeSketchId ?? ''];
      if (skUndo?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(skUndo.entities).filter((e) => e.kind === 'spline')).toHaveLength(1);

      await page.keyboard.press('Control+y');
      const afterRedo = await harness.readDocument();
      const skRedo = afterRedo.nodes[afterRedo.activeSketchId ?? ''];
      if (skRedo?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(skRedo.entities).filter((e) => e.kind === 'spline')).toHaveLength(2);

      // Esc leaves active Spline tool back to Select.
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');

      // In Part mode (no active sketch), pressing S still invokes sketch-on-face prompt/flow instead of Spline.
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.keyboard.press('s');
      await expect(page.getByTestId('status-pill')).not.toContainText('Spline');
    } finally {
      await driver.dispose();
    }
  });
});
