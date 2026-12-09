import { expect, test } from '@playwright/test';
import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
} from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver, enterNumericValue } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_RECT_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const p0 = nextId();
  const p1 = nextId();
  const p2 = nextId();
  const p3 = nextId();
  const l0 = nextId();
  const l1 = nextId();
  const l2 = nextId();
  const l3 = nextId();
  const dw = nextId();
  const dh = nextId();
  const c0 = nextId();
  const c1 = nextId();
  const c2 = nextId();
  const c3 = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: p0,
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p1,
      kind: 'point',
      xMm: 60,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p2,
      kind: 'point',
      xMm: 60,
      yMm: 40,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p3,
      kind: 'point',
      xMm: 0,
      yMm: 40,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: l0,
      kind: 'line',
      startPointId: p0,
      endPointId: p1,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: l1,
      kind: 'line',
      startPointId: p1,
      endPointId: p2,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: l2,
      kind: 'line',
      startPointId: p2,
      endPointId: p3,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: l3,
      kind: 'line',
      startPointId: p3,
      endPointId: p0,
      construction: false,
    }),
    addSketchDimensionCommand(sketchId, {
      id: dw,
      kind: 'length',
      entityIds: [l0],
      value: 60,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 30, y: 0 },
    }),
    addSketchDimensionCommand(sketchId, {
      id: dh,
      kind: 'length',
      entityIds: [l1],
      value: 40,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 60, y: 20 },
    }),
    addSketchConstraintCommand(sketchId, { id: c0, kind: 'horizontal', entityIds: [l0] }),
    addSketchConstraintCommand(sketchId, { id: c1, kind: 'vertical', entityIds: [l1] }),
    addSketchConstraintCommand(sketchId, { id: c2, kind: 'horizontal', entityIds: [l2] }),
    addSketchConstraintCommand(sketchId, { id: c3, kind: 'vertical', entityIds: [l3] }),
  ];
});

test.describe('sketch.rect input parity journey', () => {
  test('draws a closed rectangle with NumberPad sizes, keeps v2 dialog open on empty tap, and matches across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');
      await expect(page.getByTestId('rail-tool-sketch.rect')).toContainText('Rectangle');

      await page.getByTestId('rail-tool-sketch.rect').click();
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Rectangle');
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('popup-field-width')).toContainText('0.00 mm');

      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });

      await page.getByTestId('popup-field-width').click();
      if (driver.kind === 'mouse') {
        await expect(page.getByTestId('popup-input-width')).toBeFocused();
      }
      await enterNumericValue(page, driver.kind, '60', 'next');
      await enterNumericValue(page, driver.kind, '40', 'done');

      await expect(page.getByTestId('number-pad')).toHaveCount(0);
      await expect(page.getByTestId('popup-field-width')).toContainText('60.00');
      await expect(page.getByTestId('popup-field-height')).toContainText('40.00');
      await expect(page.getByTestId('canvas-field-width')).toContainText('60.00');
      await expect(page.getByTestId('canvas-field-height')).toContainText('40.00');

      if (driver.kind === 'mouse') {
        await expect(page.getByTestId('popup-input-startX')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('popup-input-startY')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('popup-option-type-2-point-corner')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('popup-option-type-center')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('tool-popup-cancel')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('tool-popup-apply')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(page.getByTestId('popup-field-width')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('tool-popup-apply')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('tool-popup-cancel')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('popup-option-type-center')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('popup-option-type-2-point-corner')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByTestId('popup-field-startY')).toBeFocused();
      }

      // Tapping empty space shrinks the dialog to a pill without committing; tapping it expands again.
      await driver.tap({ dx: 200, dy: -180 });
      await expect(page.getByTestId('tool-popup-pill')).toBeVisible();
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const beforeApply = await harness.readDocument();
      const sketchId = beforeApply.activeSketchId ?? '';
      const sketchNode = beforeApply.nodes[sketchId];
      expect(Object.keys(sketchNode?.kind === 'sketch' ? sketchNode.entities : {})).toHaveLength(0);

      await page.getByTestId('tool-pill-expand').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('tool-popup-pill')).toHaveCount(0);

      if (driver.kind === 'mouse') {
        await page.getByTestId('popup-field-height').click();
        await expect(page.getByTestId('popup-input-height')).toBeFocused();
        await enterNumericValue(page, driver.kind, '40', 'apply');
      } else {
        await page.getByTestId('tool-popup-apply').click();
      }

      // Apply returns to Select; Part mode Extrude is enabled because a closed profile exists.
      await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');

      expect(await harness.readDocument()).toEqual(EXPECTED_RECT_DOC);
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });
});
