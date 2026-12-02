import { expect, test } from '@playwright/test';
import { addSketchDimensionCommand, addSketchEntityCommand } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_CIRCLE_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const cId = nextId();
  const circleId = nextId();
  const dimId = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: cId,
      kind: 'point',
      xMm: 10,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: cId,
      diameterMm: 30,
      construction: false,
    }),
    addSketchDimensionCommand(sketchId, {
      id: dimId,
      kind: 'diameter',
      entityIds: [circleId],
      value: 30,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 10, y: -11 },
    }),
  ];
});

test.describe('sketch.circle input parity journey', () => {
  test('draws a circle by diameter via NumberPad and matches across mouse, touch, and pen', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.circle').click();
      await driver.tap({ dx: 40, dy: -40 });

      await page.getByTestId('popup-field-diameter').click();
      await page.getByTestId('numpad-key-3').click();
      await page.getByTestId('numpad-key-0').click();
      await page.getByTestId('numpad-done').click();

      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      expect(await harness.readDocument()).toEqual(EXPECTED_CIRCLE_DOC);
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });
});
