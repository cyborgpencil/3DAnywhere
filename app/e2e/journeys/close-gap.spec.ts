import { expect, test, type Page } from '@playwright/test';
import { addSketchConstraintCommand, addSketchEntityCommand, getSketchNode } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  type HarnessClient,
  type InputDriver,
  gotoApp,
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

async function dragSelectedNode(
  page: Page,
  driver: InputDriver,
  isDesktopMouse: boolean,
  from: { readonly dx: number; readonly dy: number },
  to: { readonly dx: number; readonly dy: number },
  onMidDrag?: () => Promise<void>,
): Promise<void> {
  if (isDesktopMouse) {
    const box = await page.getByTestId('app-canvas').boundingBox();
    if (!box) throw new Error('Missing canvas box');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx + from.dx, cy + from.dy);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(cx + to.dx, cy + to.dy, { steps: 10 });
    await waitTwoFrames(page);
    await onMidDrag?.();
    await page.mouse.up({ button: 'left' });
  } else {
    await driver.drag(from, to, 10);
  }
}

async function assertPromptClearance(page: Page): Promise<void> {
  const prompt = page.getByTestId('blocked-move-prompt');
  await expect(prompt).toBeVisible();
  await expect(prompt.locator('h1, h2, h3')).toHaveCount(0);
  const notNowBox = await page.getByTestId('blocked-move-not-now').boundingBox();
  const applyBox = await page.getByTestId('blocked-move-apply-fix').boundingBox();
  const promptBox = await prompt.boundingBox();
  const tabsBox = await page.getByTestId('bottom-tabs').boundingBox();
  const cubeBox = await page.getByTestId('view-cube-card').boundingBox();
  const vp = page.viewportSize();
  if (!notNowBox || !applyBox || !promptBox || !tabsBox || !cubeBox || !vp) {
    throw new Error('Missing layout box for blocked-move prompt');
  }
  expect(notNowBox.height).toBeGreaterThanOrEqual(44);
  expect(applyBox.height).toBeGreaterThanOrEqual(44);
  expect(promptBox.y + promptBox.height).toBeLessThanOrEqual(tabsBox.y + 1);
  const clearsCubeX = promptBox.x + promptBox.width <= cubeBox.x + 1;
  const clearsCubeY = promptBox.y + promptBox.height <= cubeBox.y + 1;
  expect(clearsCubeX || clearsCubeY).toBe(true);
  if (vp.width < 1000) {
    expect(promptBox.x + promptBox.width <= 376 || promptBox.x >= 376).toBe(true);
  }
}

async function verifyBlockedNodeAndLockedLength(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
  isDesktopMouse: boolean,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });

  // Place a node locked at (0, 0) via typed X/Y dims -> blocked at once on drag (2 blockers).
  await page.getByTestId('rail-tool-sketch.node').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('popup-field-x').click();
  await enterNumericValue(page, driver.kind, '0', 'next');
  await enterNumericValue(page, driver.kind, '0', 'done');
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.node').click();

  await driver.tap({ dx: 0, dy: 0 });
  await dragSelectedNode(
    page,
    driver,
    isDesktopMouse,
    { dx: 0, dy: 0 },
    { dx: 80, dy: -60 },
    async () => {
      await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-drag-blocked', 'true');
      const blockers = await page.getByTestId('app-canvas').getAttribute('data-drag-blockers');
      expect(blockers?.split(',').filter(Boolean)).toHaveLength(2);
      await expect(page.getByTestId('status-pill')).toContainText('+1 more');
      await expect(page.getByTestId('blocked-move-prompt')).toBeHidden();
    },
  );
  expect(await sortedSketchPoints(harness)).toEqual([[0, 0]]);
  const stateAfterNodeDrag = await harness.readHarnessState();
  expect(stateAfterNodeDrag.idleDrag?.lastOutcome?.blocked).toBe(true);
  expect(stateAfterNodeDrag.idleDrag?.lastOutcome?.blockerIds).toHaveLength(2);
  expect(stateAfterNodeDrag.idleDrag?.pendingBlockedFix?.blockerIds).toHaveLength(2);
  await expect(page.getByTestId('status-pill')).toContainText('+1 more');
  await expect(page.getByTestId('blocked-move-prompt')).toBeVisible();
  await page.getByTestId('blocked-move-not-now').click();
  await expect(page.getByTestId('blocked-move-prompt')).toBeHidden();

  // Draw a 30 mm line from the locked origin node to (30, 0) with locked length.
  await page.getByTestId('rail-tool-sketch.line').click();
  await driver.tap({ dx: 0, dy: 0 });
  await page.getByTestId('popup-field-length').click();
  await enterNumericValue(page, driver.kind, '30', 'done');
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

  // Drag (30, 0) -> (60, 0): mid-drag glow/cross/hint without prompt, then prompt on lift -> Not now.
  await driver.tap({ dx: 120, dy: 0 });
  await dragSelectedNode(
    page,
    driver,
    isDesktopMouse,
    { dx: 120, dy: 0 },
    { dx: 240, dy: 0 },
    async () => {
      await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-drag-blocked', 'true');
      await expect(page.getByTestId('app-canvas')).toHaveAttribute(
        'data-drag-blockers',
        lengthDim.id,
      );
      await expect(page.getByTestId(`dim-label-${lengthDim.id}`)).toHaveAttribute(
        'data-dim-style',
        'bad',
      );
      await expect(page.getByTestId('blocked-drag-indicator')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText(
        'Blocked: 30.00 mm on Line 1 holds this node',
      );
      await expect(page.getByTestId('blocked-move-prompt')).toBeHidden();
    },
  );
  await assertPromptClearance(page);
  await expect(page.getByTestId('blocked-move-prompt')).toContainText(
    'Make 30.00 mm a reference dimension?',
  );
  await page.getByTestId('blocked-move-not-now').click();
  await expect(page.getByTestId('blocked-move-prompt')).toBeHidden();
  const afterNotNow = await harness.readDocument();
  expect(
    getSketchNode(afterNotNow, afterNotNow.activeSketchId ?? '')?.dimensions[lengthDim.id],
  ).toMatchObject({ locked: true, reference: false, value: 30 });
  expect(await sortedSketchPoints(harness)).toEqual([
    [0, 0],
    [0, 0],
    [30, 0],
  ]);

  if (isDesktopMouse) {
    await dragSelectedNode(page, driver, true, { dx: 120, dy: 0 }, { dx: 240, dy: 0 });
    await expect(page.getByTestId('blocked-move-prompt')).toBeVisible();
    const notNowBtn = page.getByTestId('blocked-move-not-now');
    const applyFixBtn = page.getByTestId('blocked-move-apply-fix');
    const notNowBadge = page.getByTestId('blocked-move-not-now-kbd');
    const applyFixBadge = page.getByTestId('blocked-move-apply-fix-kbd');
    await expect(notNowBadge).toBeVisible();
    await expect(notNowBadge).toHaveText('Esc');
    await expect(applyFixBadge).toBeVisible();
    await expect(applyFixBadge).toHaveText('Enter');
    for (const badge of [notNowBadge, applyFixBadge]) {
      const fontSize = await badge.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).fontSize),
      );
      expect(fontSize).toBeGreaterThanOrEqual(11);
    }
    await expect(notNowBtn).toHaveAttribute('aria-keyshortcuts', 'Escape');
    await expect(applyFixBtn).toHaveAttribute('aria-keyshortcuts', 'Enter');
    await expect(applyFixBtn).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(notNowBtn).toBeFocused();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
    await notNowBtn.hover();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('blocked-move-prompt')).toBeHidden();
    const afterEsc = await harness.readDocument();
    expect(
      getSketchNode(afterEsc, afterEsc.activeSketchId ?? '')?.dimensions[lengthDim.id],
    ).toMatchObject({ locked: true, reference: false, value: 30 });
  }

  // Repeat blocked drag -> Apply fix (Enter on desktop, click on touch/pen) -> reference dim & 60 mm.
  await dragSelectedNode(page, driver, isDesktopMouse, { dx: 120, dy: 0 }, { dx: 240, dy: 0 });
  await expect(page.getByTestId('blocked-move-prompt')).toBeVisible();
  if (isDesktopMouse) {
    await page.keyboard.press('Enter');
  } else {
    await page.getByTestId('blocked-move-apply-fix').click();
  }
  await expect(page.getByTestId('blocked-move-prompt')).toBeHidden();
  const afterFix = await harness.readDocument();
  expect(
    getSketchNode(afterFix, afterFix.activeSketchId ?? '')?.dimensions[lengthDim.id],
  ).toMatchObject({ locked: false, reference: true, value: 60 });
  await expect(page.getByTestId(`dim-label-${lengthDim.id}`)).toHaveAttribute(
    'data-dim-style',
    'ref',
  );
  await expect(page.getByTestId(`dim-label-${lengthDim.id}`)).toContainText('(60.00)');
  expect(await sortedSketchPoints(harness)).toEqual([
    [0, 0],
    [0, 0],
    [60, 0],
  ]);

  // One Undo restores pre-drag locked dimension and (30, 0) point.
  if (isDesktopMouse) {
    await page.keyboard.press('Control+z');
  } else {
    await page.getByTestId('rail-undo').click();
  }
  const afterUndo = await harness.readDocument();
  expect(
    getSketchNode(afterUndo, afterUndo.activeSketchId ?? '')?.dimensions[lengthDim.id],
  ).toMatchObject({ locked: true, reference: false, value: 30 });
  expect(await sortedSketchPoints(harness)).toEqual([
    [0, 0],
    [0, 0],
    [30, 0],
  ]);
}

test.describe('close-gap Option A drag-merge and solver-driven node drag journey', () => {
  test('merges open ends, keeps rectangles rectangular, stops on locked lengths, and matches across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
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
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled();
      // The 3D engine starts on entering Part and owns the status pill until it is ready; the drag
      // checks below read the pill, so wait for the engine (slow on a loaded machine).
      await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
        timeout: 120_000,
      });

      const isDesktopMouse = testInfo.project.name === 'desktop-mouse';
      await verifyRectangleCornerDrag(page, driver, harness, isDesktopMouse);
      await verifyBlockedNodeAndLockedLength(page, driver, harness, isDesktopMouse);
    } finally {
      await driver.dispose();
    }
  });
});
