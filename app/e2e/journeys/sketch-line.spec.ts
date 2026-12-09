import { expect, test } from '@playwright/test';
import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  type ProjectDocument,
} from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

function sketchLines(doc: ProjectDocument): { a: [number, number]; b: [number, number] }[] {
  const sketch = doc.nodes[doc.activeSketchId ?? ''];
  if (sketch?.kind !== 'sketch') return [];
  const pt = (id: string): [number, number] => {
    const e = sketch.entities[id];
    return e?.kind === 'point' ? [e.xMm, e.yMm] : [NaN, NaN];
  };
  return Object.values(sketch.entities).flatMap((e) =>
    e.kind === 'line' ? [{ a: pt(e.startPointId), b: pt(e.endPointId) }] : [],
  );
}

const EXPECTED_LINE_LOOP_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const p0 = nextId();
  const p1 = nextId();
  const p2 = nextId();
  const p3 = nextId();
  const l0 = nextId();
  const l1 = nextId();
  const l2 = nextId();
  const l3 = nextId();
  const dClose = nextId();
  // Auto constraints while drawing (DESIGN.md §8): each axis-aligned segment gets H or V.
  const autoKinds = ['horizontal', 'vertical', 'horizontal', 'vertical'] as const;
  const autoIds = [l0, l1, l2, l3].map(() => nextId());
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
      xMm: 30,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p2,
      kind: 'point',
      xMm: 30,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p3,
      kind: 'point',
      xMm: 0,
      yMm: 20,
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
      id: dClose,
      kind: 'length',
      entityIds: [l3],
      value: 20,
      locked: true,
      reference: false,
      labelOffsetMm: { x: 0, y: 14 },
    }),
    ...[l0, l1, l2, l3].map((lineId, i) =>
      addSketchConstraintCommand(sketchId, {
        id: autoIds[i] ?? '',
        kind: autoKinds[i] ?? 'horizontal',
        entityIds: [lineId],
      }),
    ),
  ];
});

test.describe('sketch.line input parity journey', () => {
  test('closes a line loop by tapping first node, checks Apply/Discard prompt, and matches across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.line').click();

      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 120, dy: 0 });
      await driver.tap({ dx: 120, dy: -80 });
      await driver.tap({ dx: 0, dy: -80 });
      await driver.tap({ dx: 0, dy: 0 });

      await page.getByTestId('tool-popup-apply').click();
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      expect(await harness.readDocument()).toEqual(EXPECTED_LINE_LOOP_DOC);

      // Leaving with unapplied work opens Apply / Discard prompt; Discard keeps document untouched.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 160, dy: -40 });
      await driver.tap({ dx: 200, dy: -40 });
      await page.getByTestId('rail-tool-sketch.line').click();
      await expect(page.getByTestId('leave-tool-prompt')).toBeVisible();

      await page.getByTestId('leave-tool-discard').click();
      await expect(page.getByTestId('leave-tool-prompt')).toHaveCount(0);
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      expect(await harness.readDocument()).toEqual(EXPECTED_LINE_LOOP_DOC);

      await page.getByTestId('mode-dropdown').click();

      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();

      // T-stem: a line started on an existing line's midpoint (next to its H glyph) creates a T-stem.
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 80, dy: 0 });
      await driver.tap({ dx: 80, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();
      await expect
        .poll(async () => sketchLines(await harness.readDocument()))
        .toContainEqual({ a: [20, 0], b: [20, 20] });

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: -120 });
      await driver.tap({ dx: 160, dy: -120 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 80, dy: -120 });
      await driver.tap({ dx: 80, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();
      await expect
        .poll(async () => sketchLines(await harness.readDocument()))
        .toContainEqual({ a: [20, 30], b: [20, 25] });
      expect(sketchLines(await harness.readDocument())).toHaveLength(4);
    } finally {
      await driver.dispose();
    }
  });
});
