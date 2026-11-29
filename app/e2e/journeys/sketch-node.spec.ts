import { expect, test } from '@playwright/test';
import { addSketchDimensionCommand, addSketchEntityCommand, getSketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_NODE_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const ptId = nextId();
  const dimY = nextId();
  return [
    addSketchEntityCommand(sketchId, {
      id: ptId,
      kind: 'point',
      xMm: 10,
      yMm: 25,
      construction: false,
    }),
    addSketchDimensionCommand(sketchId, {
      id: dimY,
      kind: 'distance-y',
      entityIds: [ptId],
      value: 25,
      locked: true,
      reference: false,
      labelOffsetMm: { x: -12, y: 0 },
    }),
  ];
});

test.describe('sketch.node input parity and snap toggle journey', () => {
  test('places a node with typed Y via NumberPad, toggles Snap off, and matches across drivers', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.node').click();

      await driver.tap({ dx: 40, dy: -40 });
      await page.getByTestId('popup-field-y').click();
      await page.getByTestId('numpad-key-2').click();
      await page.getByTestId('numpad-key-5').click();
      await page.getByTestId('numpad-done').click();

      await page.getByTestId('tool-popup-apply').click();
      expect(await harness.readDocument()).toEqual(EXPECTED_NODE_DOC);

      // Verify Snap master switch turns off the green dot and disables 5 mm grid snap.
      await expect(page.getByTestId('snap-active-dot')).toBeVisible();
      await page.getByTestId('rail-snap').click();
      await expect(page.getByTestId('snap-menu')).toBeVisible();
      await page.getByTestId('snap-master-toggle').click();
      await expect(page.getByTestId('snap-active-dot')).toHaveCount(0);

      await page.getByTestId('rail-snap').click();
      await driver.tap({ dx: 13, dy: -13 });
      await page.getByTestId('tool-popup-apply').click();

      const afterSnapOff = await harness.readDocument();
      const sketch = getSketchNode(afterSnapOff, afterSnapOff.activeSketchId ?? '');
      const points = Object.values(sketch?.entities ?? {}).filter((e) => e.kind === 'point');
      expect(points).toHaveLength(2);
      expect(points.some((p) => p.xMm === 3.25 && p.yMm === 3.25)).toBe(true);

      // Restore Snap master switch ON.
      await page.getByTestId('rail-snap').click();
      await page.getByTestId('snap-master-toggle').click();
      await expect(page.getByTestId('snap-active-dot')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });
});
