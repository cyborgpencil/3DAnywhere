import { expect, test } from '@playwright/test';
import { addSketchEntityCommand } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, enterNumericValue } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_ELLIPSE_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const centerId = nextId();
  const ellipseId = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: centerId,
      kind: 'point',
      xMm: 0,
      yMm: -20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: ellipseId,
      kind: 'ellipse',
      centerPointId: centerId,
      majorRadiusMm: 30,
      minorRadiusMm: 15,
      angleDeg: 0,
      construction: false,
    }),
  ];
});

test.describe('sketch.ellipse journey and parity (S5)', () => {
  test('draws a Center + axes ellipse via Shapes flyout and matches across mouse, touch, and pen', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-shapes').click();
      await expect(page.getByTestId('shapes-flyout')).toBeVisible();
      await page.getByTestId('shapes-ellipse').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-shapes')).toHaveClass(/rb--active/);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');

      // Open lower/right canvas coordinates clear of ToolPopup on 752x835 (4 px/mm)
      await driver.tap({ dx: 0, dy: 80 });
      await driver.tap({ dx: 120, dy: 80 });
      await driver.tap({ dx: 0, dy: 140 });

      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      expect(await harness.readDocument()).toEqual(EXPECTED_ELLIPSE_DOC);

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });

  test('supports Shapes keyboard nav, typed Major/Minor/Angle/Center, Corner box, Construction, Undo/Redo & Esc on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop keyboard & dialog workflow.');
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Shapes keyboard navigation -> Ellipse
      const shapesBtn = page.getByTestId('rail-shapes');
      await shapesBtn.focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('shapes-flyout')).toBeVisible();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('shapes-ellipse')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText('Ellipse');

      // Match sketch-tools-02-ellipse: Center (30, 10), Major 60, Minor 32, Angle 20°
      await page.getByTestId('popup-field-centerX').click();
      await enterNumericValue(page, 'mouse', '30', 'done');
      await page.getByTestId('popup-field-centerY').click();
      await enterNumericValue(page, 'mouse', '10', 'done');
      await page.getByTestId('popup-field-major').click();
      await enterNumericValue(page, 'mouse', '60', 'done');
      await page.getByTestId('popup-field-minor').click();
      await enterNumericValue(page, 'mouse', '32', 'done');
      await page.getByTestId('popup-field-angle').click();
      await enterNumericValue(page, 'mouse', '20', 'none');

      await expect(page.getByTestId('ellipse-axis-chip')).toHaveCount(2);
      await expect(page.getByTestId('ellipse-axis-chip').first()).toContainText('Major 60.00');
      await expect(page.getByTestId('ellipse-axis-chip').last()).toContainText('Minor 32.00');
      await expect(page.getByTestId('ellipse-angle-chip')).toHaveText('20.0°');

      await page.screenshot({ path: testInfo.outputPath('s5-ellipse-desktop.png') });

      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');

      const doc1 = await harness.readDocument();
      const sk1 = doc1.nodes[doc1.activeSketchId ?? ''];
      if (sk1?.kind !== 'sketch') throw new Error('Expected active sketch');
      const ellipses1 = Object.values(sk1.entities).filter((e) => e.kind === 'ellipse');
      expect(ellipses1).toHaveLength(1);
      expect(ellipses1[0]).toMatchObject({
        kind: 'ellipse',
        majorRadiusMm: 30,
        minorRadiusMm: 16,
        angleDeg: 20,
        construction: false,
      });

      // One-step Undo & Redo
      await page.keyboard.press('Control+z');
      const docUndo = await harness.readDocument();
      const skUndo = docUndo.nodes[docUndo.activeSketchId ?? ''];
      if (skUndo?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(skUndo.entities).filter((e) => e.kind === 'ellipse')).toHaveLength(0);

      await page.keyboard.press('Control+y');
      const docRedo = await harness.readDocument();
      const skRedo = docRedo.nodes[docRedo.activeSketchId ?? ''];
      if (skRedo?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(skRedo.entities).filter((e) => e.kind === 'ellipse')).toHaveLength(1);

      // Corner box + Construction ellipse -> 2nd ellipse, still only 1 closed profile
      await page.getByTestId('rail-shapes').click();
      await page.getByTestId('shapes-ellipse').click();
      await page.getByTestId('popup-option-mode-corner-box').click();
      await page.getByTestId('popup-option-kind-construction').click();
      await driver.tap({ dx: -40, dy: 80 });
      await driver.tap({ dx: 40, dy: 120 });
      await page.getByTestId('tool-popup-apply').click();

      const doc2 = await harness.readDocument();
      const sk2 = doc2.nodes[doc2.activeSketchId ?? ''];
      if (sk2?.kind !== 'sketch') throw new Error('Expected active sketch');
      const ellipses2 = Object.values(sk2.entities).filter((e) => e.kind === 'ellipse');
      expect(ellipses2).toHaveLength(2);
      expect(ellipses2.filter((e) => e.construction)).toHaveLength(1);

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await driver.dispose();
    }
  });
});
