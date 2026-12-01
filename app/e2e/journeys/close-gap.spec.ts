import { expect, test, type Page } from '@playwright/test';
import { addSketchConstraintCommand, addSketchEntityCommand, getSketchNode } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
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

async function sortedSketchPoints(harness: HarnessClient): Promise<[number, number][]> {
  const doc = await harness.readDocument();
  const sketch = getSketchNode(doc, doc.activeSketchId ?? '');
  return Object.values(sketch?.entities ?? {})
    .flatMap((e) => (e.kind === 'point' ? [[e.xMm, e.yMm] as [number, number]] : []))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

async function waitTwoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

async function verifyRectangleCornerDrag(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
  isDesktopMouse: boolean,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();

  if (isDesktopMouse) {
    await driver.hover({ dx: 120, dy: -80 });
    await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-cursor', 'grab');
    await driver.tap({ dx: 120, dy: -80 });
    const docBeforeEsc = await harness.readDocument();
    const box = await page.getByTestId('app-canvas').boundingBox();
    if (!box) throw new Error('Missing canvas box');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx + 120, cy - 80);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(cx + 200, cy - 140, { steps: 6 });
    await waitTwoFrames(page);
    await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-drag-blocked', 'false');
    await page.keyboard.press('Escape');
    await page.mouse.up({ button: 'left' });
    expect(await harness.readDocument()).toEqual(docBeforeEsc);
  }

  await driver.tap({ dx: 120, dy: -80 });
  await expect(page.getByTestId('selected-node-tag')).toBeVisible();
  await driver.drag({ dx: 120, dy: -80 }, { dx: 200, dy: -140 }, 10);

  expect(await sortedSketchPoints(harness)).toEqual([
    [0, 0],
    [0, 35],
    [50, 0],
    [50, 35],
  ]);
  await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
  expect((await harness.readHarnessState()).idleDrag?.lastOutcome?.blocked).toBe(false);

  if (isDesktopMouse) {
    await page.keyboard.press('Control+z');
  } else {
    await page.getByTestId('rail-undo').click();
  }
  expect(await sortedSketchPoints(harness)).toEqual([
    [0, 0],
    [0, 20],
    [30, 0],
    [30, 20],
  ]);
}

async function verifyBlockedNodeAndLockedLength(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
  isDesktopMouse: boolean,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });

  // Place a node locked at (0, 0) via typed X/Y dims -> blocked at once on drag.
  await page.getByTestId('rail-node').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('popup-field-x').click();
  await page.getByTestId('numpad-key-0').click();
  await page.getByTestId('numpad-next').click();
  await page.getByTestId('numpad-key-0').click();
  await page.getByTestId('numpad-done').click();
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-node').click();

  await driver.tap({ dx: 0, dy: 0 });
  if (isDesktopMouse) {
    const box = await page.getByTestId('app-canvas').boundingBox();
    if (!box) throw new Error('Missing canvas box');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(cx + 80, cy - 60, { steps: 6 });
    await waitTwoFrames(page);
    await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-drag-blocked', 'true');
    const blockers = await page.getByTestId('app-canvas').getAttribute('data-drag-blockers');
    expect(blockers?.split(',').filter(Boolean)).toHaveLength(1);
    await page.mouse.up({ button: 'left' });
  } else {
    await driver.drag({ dx: 0, dy: 0 }, { dx: 80, dy: -60 }, 8);
  }
  expect(await sortedSketchPoints(harness)).toEqual([[0, 0]]);
  const stateAfterNodeDrag = await harness.readHarnessState();
  expect(stateAfterNodeDrag.idleDrag?.lastOutcome?.blocked).toBe(true);
  expect(stateAfterNodeDrag.idleDrag?.lastOutcome?.blockerIds).toHaveLength(1);

  // Draw a 30 mm line from the locked origin node to (30, 0) with locked length.
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('popup-field-length').click();
  await page.getByTestId('numpad-key-3').click();
  await page.getByTestId('numpad-key-0').click();
  await page.getByTestId('numpad-done').click();
  await driver.tap({ dx: 120, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.line').click();

  const beforeLenDrag = await harness.readDocument();
  const sketchBefore = getSketchNode(beforeLenDrag, beforeLenDrag.activeSketchId ?? '');
  const lengthDim = Object.values(sketchBefore?.dimensions ?? {}).find(
    (d) => d.kind === 'length' && d.locked,
  );
  expect(lengthDim?.value).toBe(30);
  if (!lengthDim) throw new Error('Missing locked length dimension');

  // Drag the (30, 0) endpoint past 30 mm to (60, 0) -> stops at (30, 0) & stays locked.
  await driver.tap({ dx: 120, dy: 0 });
  if (isDesktopMouse) {
    const box = await page.getByTestId('app-canvas').boundingBox();
    if (!box) throw new Error('Missing canvas box');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx + 120, cy);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(cx + 240, cy, { steps: 10 });
    await waitTwoFrames(page);
    await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-drag-blocked', 'true');
    await expect(page.getByTestId('app-canvas')).toHaveAttribute(
      'data-drag-blockers',
      lengthDim.id,
    );
    await page.mouse.up({ button: 'left' });
  } else {
    await driver.drag({ dx: 120, dy: 0 }, { dx: 240, dy: 0 }, 10);
  }

  const afterLenDrag = await harness.readDocument();
  const sketchAfter = getSketchNode(afterLenDrag, afterLenDrag.activeSketchId ?? '');
  expect(sketchAfter?.dimensions[lengthDim.id]).toMatchObject({ locked: true, value: 30 });
  expect(await sortedSketchPoints(harness)).toEqual([
    [0, 0],
    [0, 0],
    [30, 0],
  ]);
  const stateAfterLenDrag = await harness.readHarnessState();
  expect(stateAfterLenDrag.idleDrag?.lastOutcome).toMatchObject({
    kind: 'moved',
    blocked: true,
    blockerIds: [lengthDim.id],
  });
}

test.describe('close-gap Option A drag-merge and solver-driven node drag journey', () => {
  test('merges open ends, keeps rectangles rectangular, stops on locked lengths, and matches across drivers', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.waitForSolverReady();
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

      // No tool active: tap open end at (0, 0) to select it, then drag to partner (0, 20).
      await driver.tap({ dx: 0, dy: 0 });
      await expect(page.getByTestId('selected-node-tag')).toBeVisible();
      await driver.drag({ dx: 0, dy: 0 }, { dx: 0, dy: -80 });

      await expect(page.getByTestId('status-pill')).toContainText('Shape closed');
      await expect(page.getByTestId('canvas-overlays')).toContainText('Profile 1 · closed');
      expect(await harness.readDocument()).toEqual(EXPECTED_CLOSED_BY_DRAG_DOC);
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();

      const isDesktopMouse = testInfo.project.name === 'desktop-mouse';
      await verifyRectangleCornerDrag(page, driver, harness, isDesktopMouse);
      await verifyBlockedNodeAndLockedLength(page, driver, harness, isDesktopMouse);
    } finally {
      await driver.dispose();
    }
  });
});
