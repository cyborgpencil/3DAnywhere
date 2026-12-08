import { expect, test } from '@playwright/test';
import { addSketchEntityCommand } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_ARC_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const sId = nextId();
  const eId = nextId();
  const mId = nextId();
  const arcId = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: sId,
      kind: 'point',
      xMm: 0,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: eId,
      kind: 'point',
      xMm: 30,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: mId,
      kind: 'point',
      xMm: 15,
      yMm: 25,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: arcId,
      kind: 'arc',
      startPointId: sId,
      endPointId: eId,
      midPointId: mId,
      construction: false,
    }),
  ];
});

test.describe('sketch.arc input parity journey', () => {
  test('draws a 3-point arc tagged open path, offers open-sketch Extrude, and matches across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.arc').click();

      await driver.tap({ dx: 0, dy: -40 });
      await driver.tap({ dx: 120, dy: -40 });
      await driver.tap({ dx: 60, dy: -100 });

      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('open-path-tag')).toContainText('open path');
      expect(await harness.readDocument()).toEqual(EXPECTED_ARC_DOC);
      // An open sketch can still be extruded (surface at 0 mm, solid with a thickness; DESIGN.md §8).
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });
});
