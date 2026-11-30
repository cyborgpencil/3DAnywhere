import { expect, test } from '@playwright/test';
import { addSketchConstraintCommand, addSketchEntityCommand } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_CLOSED_BY_DRAG_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const p0 = nextId();
  const p1 = nextId();
  const p2 = nextId();
  nextId(); // p3 was created on Apply and merged into p0.
  const l0 = nextId();
  const l1 = nextId();
  const l2 = nextId();
  // Auto H / V from drawing; the last segment's Horizontal is dropped when the gap is closed.
  const h0 = nextId();
  const v1 = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: p0,
      kind: 'point',
      xMm: 0,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p1,
      kind: 'point',
      xMm: 30,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p2,
      kind: 'point',
      xMm: 30,
      yMm: 0,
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
      endPointId: p0,
      construction: false,
    }),
    addSketchConstraintCommand(sketchId, { id: h0, kind: 'horizontal', entityIds: [l0] }),
    addSketchConstraintCommand(sketchId, { id: v1, kind: 'vertical', entityIds: [l1] }),
  ];
});

test.describe('close-gap Option A drag-merge journey', () => {
  test('selects an open end with no tool active, drags onto partner open end, and merges identically across drivers', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Draw a 3-segment open chain and Apply, then leave Line.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: -80 });
      await driver.tap({ dx: 120, dy: -80 });
      await driver.tap({ dx: 120, dy: 0 });
      await driver.tap({ dx: 0, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.line').click();

      await expect(page.getByTestId('open-end-tag')).toHaveCount(2);
      // An open sketch can still be extruded (surface at 0 mm, solid with a thickness; DESIGN.md §8).
      await expect(page.getByTestId('rail-extrude')).toBeVisible();

      // No tool active: tap open end at (0, 0) to select it, then drag to partner (0, 20).
      await driver.tap({ dx: 0, dy: 0 });
      await expect(page.getByTestId('selected-node-tag')).toBeVisible();
      await driver.drag({ dx: 0, dy: 0 }, { dx: 0, dy: -80 });

      await expect(page.getByTestId('toast-bar')).toContainText('Shape closed');
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      await expect(page.getByTestId('rail-extrude')).toBeVisible();
      expect(await harness.readDocument()).toEqual(EXPECTED_CLOSED_BY_DRAG_DOC);
    } finally {
      await driver.dispose();
    }
  });
});
