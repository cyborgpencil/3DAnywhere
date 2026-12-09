import { expect, test } from '@playwright/test';
import { addSketchConstraintCommand, addSketchEntityCommand, type NodeId } from '@3da/core';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { buildExpectedResetDoc } from '../fixtures/sketchParityDoc';

const EXPECTED_MIRROR_DOC = buildExpectedResetDoc((sketchId, nextId) => {
  const p1 = nextId();
  const p2 = nextId();
  const l1 = nextId();
  const autoV1 = nextId();
  const p3 = nextId();
  const p4 = nextId();
  const l2 = nextId();
  const autoV2 = nextId();
  const copyP1 = nextId();
  const sym1 = nextId();
  const copyP2 = nextId();
  const sym2 = nextId();
  const copyL1 = nextId();

  return [
    addSketchEntityCommand(sketchId, {
      id: p1,
      kind: 'point',
      xMm: 25,
      yMm: -10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p2,
      kind: 'point',
      xMm: 25,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: l1,
      kind: 'line',
      startPointId: p1,
      endPointId: p2,
      construction: false,
    }),
    addSketchConstraintCommand(sketchId, {
      id: autoV1,
      kind: 'vertical',
      entityIds: [l1],
    }),
    addSketchEntityCommand(sketchId, {
      id: p3,
      kind: 'point',
      xMm: 15,
      yMm: -20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p4,
      kind: 'point',
      xMm: 15,
      yMm: 20,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: l2,
      kind: 'line',
      startPointId: p3,
      endPointId: p4,
      construction: false,
    }),
    addSketchConstraintCommand(sketchId, {
      id: autoV2,
      kind: 'vertical',
      entityIds: [l2],
    }),
    addSketchEntityCommand(sketchId, {
      id: copyP1,
      kind: 'point',
      xMm: 5,
      yMm: -10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: copyP2,
      kind: 'point',
      xMm: 5,
      yMm: 10,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: copyL1,
      kind: 'line',
      startPointId: copyP1,
      endPointId: copyP2,
      construction: false,
    }),
    addSketchConstraintCommand(sketchId, {
      id: sym1,
      kind: 'symmetric',
      entityIds: [p1, copyP1, l2],
    }),
    addSketchConstraintCommand(sketchId, {
      id: sym2,
      kind: 'symmetric',
      entityIds: [p2, copyP2, l2],
    }),
  ];
});

// Helper to verify entity geometry without depending on exact internal command ordering
function summarizeLinesAndSym(
  doc: Awaited<ReturnType<ReturnType<typeof createHarnessClient>['readDocument']>>,
) {
  const sk = doc.nodes[doc.activeSketchId ?? ''];
  if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
  const lines = Object.values(sk.entities)
    .filter((e) => e.kind === 'line')
    .map((l) => {
      const a = sk.entities[l.startPointId];
      const b = sk.entities[l.endPointId];
      return a?.kind === 'point' && b?.kind === 'point'
        ? { ax: a.xMm, ay: a.yMm, bx: b.xMm, by: b.yMm, construction: l.construction }
        : null;
    });
  const sym = Object.values(sk.constraints).filter((c) => c.kind === 'symmetric').length;
  return { lines, sym, activeTool: null as NodeId | null };
}

test.describe('sketch.mirror journey and parity (S2)', () => {
  test('mirrors a line across a mirror line via Modify flyout and matches across mouse, touch, and pen', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Draw shape line at x=25 (y from -10 to 10) and axis line at x=15 (y from -20 to 20), clear of ToolPopup.
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 100, dy: 40 });
      await driver.tap({ dx: 100, dy: -40 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 60, dy: 80 });
      await driver.tap({ dx: 60, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      // Switch to Modify › Mirror
      await page.getByTestId('rail-modify').click();
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      await page.getByTestId('modify-mirror').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-modify')).toHaveClass(/rb--active/);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');

      // Pick Line 1, switch Pick -> Mirror line, pick Line 2
      await driver.tap({ dx: 100, dy: 0 });
      await expect(page.getByTestId('popup-pick-2')).toHaveText('1 line');
      await page.getByTestId('popup-option-pickStep-axis').click();
      await driver.tap({ dx: 60, dy: 0 });
      await expect(page.getByTestId('popup-pick-1')).toHaveText('Line 2');

      await page.getByTestId('tool-popup-apply').click();

      const doc = await harness.readDocument();
      const summary = summarizeLinesAndSym(doc);
      expect(summary.sym).toBe(2);
      expect(summary.lines).toHaveLength(3);
      expect(summary.lines).toEqual(summarizeLinesAndSym(EXPECTED_MIRROR_DOC).lines);

      // Verify exact deterministic document parity structure (IDs, constraints, entities)
      expect(doc).toEqual(EXPECTED_MIRROR_DOC);
    } finally {
      await driver.dispose();
    }
  });

  test('supports Modify keyboard nav, preview screenshot vs frame, Y axis, Keep original No, Undo/Redo on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop keyboard & dialog workflow.');
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      // Draw a rectangle-like L shape on the left (x in [-40, -10]) and mirror line at x = 0 (Line 3)
      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: -160, dy: 40 });
      await driver.tap({ dx: -160, dy: -60 });
      await driver.tap({ dx: -80, dy: -60 });
      await driver.tap({ dx: -40, dy: 0 });
      await driver.tap({ dx: -40, dy: 40 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-sketch.line').click();
      await driver.tap({ dx: 0, dy: 80 });
      await driver.tap({ dx: 0, dy: -80 });
      await page.getByTestId('tool-popup-apply').click();

      // Modify trigger hover tooltip & keyboard nav to Mirror
      const modifyBtn = page.getByTestId('rail-modify');
      const box = await modifyBtn.boundingBox();
      if (!box) throw new Error('Missing rail-modify bounding box');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(450);
      await expect(page.getByTestId('desktop-tooltip')).toHaveText('Modify');

      await modifyBtn.focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('modify-mirror')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tool-popup')).toBeVisible();

      // Pick first two segments, switch to Mirror line, pick center line
      await driver.tap({ dx: -160, dy: -10 });
      await driver.tap({ dx: -120, dy: -60 });
      await expect(page.getByTestId('popup-pick-2')).toHaveText('2 lines');
      await page.getByTestId('popup-option-pickStep-axis').click();
      await driver.tap({ dx: 0, dy: 0 });
      await expect(page.getByTestId('popup-pick-1')).toHaveText('Line 5');

      // Screenshot preview state beside sketch-tools-06-mirror.html (1280 x 720)
      await page.screenshot({ path: testInfo.outputPath('s2-mirror-desktop.png') });

      // Apply with Enter (Mirror closes to Select per SP2-6), then test 1-step Undo / Redo
      await page.getByTestId('tool-popup').focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);

      let doc = await harness.readDocument();
      let sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const linesBeforeUndo = Object.values(sk.entities).filter((e) => e.kind === 'line').length;
      expect(linesBeforeUndo).toBe(7); // 4 shape lines + 1 mirror line + 2 mirrored copies

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);
      await page.keyboard.press('Control+z');
      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(sk.entities).filter((e) => e.kind === 'line')).toHaveLength(5);

      await page.keyboard.press('Control+y');
      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      expect(Object.values(sk.entities).filter((e) => e.kind === 'line')).toHaveLength(7);

      // Keep original: No + Axis: Y axis deletes original picked entity and emits Construction copy
      await page.getByTestId('rail-modify').click();
      await page.getByTestId('modify-mirror').click();
      await driver.tap({ dx: -60, dy: -30 });
      await page.getByTestId('popup-option-axisKind-y').click();
      await expect(page.getByTestId('popup-pick-1')).toHaveText('Y axis');
      await page.getByTestId('popup-option-keepOriginal-no').click();
      await page.getByTestId('popup-option-kind-construction').click();
      await page.getByTestId('tool-popup-apply').click();

      doc = await harness.readDocument();
      sk = doc.nodes[doc.activeSketchId ?? ''];
      if (sk?.kind !== 'sketch') throw new Error('Expected active sketch');
      const afterDeleteOriginal = Object.values(sk.entities).filter((e) => e.kind === 'line');
      expect(afterDeleteOriginal).toHaveLength(7);
      expect(afterDeleteOriginal.some((l) => l.construction)).toBe(true);

      await page.keyboard.press('Escape');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    } finally {
      await driver.dispose();
    }
  });
});
