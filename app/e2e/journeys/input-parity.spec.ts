import { expect, test } from '@playwright/test';
import { DUMMY_POINT_TOOL_ID, getSketchNode, type ProjectDocument } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';
import expectedParityDocJson from '../fixtures/parity-point-placer.expected.json' with { type: 'json' };

const EXPECTED_PARITY_DOC = expectedParityDocJson as ProjectDocument;

test.describe('Input parity harness across mouse, touch, and pen', () => {
  test('produces the identical serialized document across all three input drivers', async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    await page.goto('/');
    await expect(page.getByTestId('app-canvas')).toBeVisible();

    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.activateTool(DUMMY_POINT_TOOL_ID);

      // Tap three points, step back the third inside the session, then drag-place the final point.
      await driver.tap({ dx: 40, dy: -40 });
      await driver.tap({ dx: -80, dy: 40 });
      await driver.tap({ dx: 120, dy: 80 });
      await harness.undo();
      await driver.drag({ dx: 0, dy: 0 }, { dx: 100, dy: -60 });

      // Nothing is committed to the document before Apply.
      const beforeApply = await harness.readDocument();
      const sketchBefore = getSketchNode(beforeApply, beforeApply.activeSketchId ?? '');
      expect(Object.keys(sketchBefore?.entities ?? {})).toHaveLength(0);

      await harness.applyTool();

      const afterApply = await harness.readDocument();
      expect(afterApply).toEqual(EXPECTED_PARITY_DOC);

      // Cancel drops unapplied work without touching the document.
      await driver.tap({ dx: -40, dy: -40 });
      await harness.cancelTool();
      expect(await harness.readDocument()).toEqual(EXPECTED_PARITY_DOC);

      // Document undo reverts the applied transaction in one step, redo restores it.
      await harness.undo();
      const afterUndo = await harness.readDocument();
      const sketchAfterUndo = getSketchNode(afterUndo, afterUndo.activeSketchId ?? '');
      expect(Object.keys(sketchAfterUndo?.entities ?? {})).toHaveLength(0);

      await harness.redo();
      expect(await harness.readDocument()).toEqual(EXPECTED_PARITY_DOC);
    } finally {
      await driver.dispose();
    }

    expect(pageErrors).toEqual([]);
  });

  test('keeps pan and zoom as view gestures without mutating the document', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.activateTool(DUMMY_POINT_TOOL_ID);

      const initialDoc = await harness.readDocument();
      const initialState = await harness.readHarnessState();

      await driver.viewPan({ dx: 0, dy: 0 }, { dx: 48, dy: 24 });
      await driver.viewZoom({ dx: 0, dy: 0 }, false);

      const nextDoc = await harness.readDocument();
      const nextState = await harness.readHarnessState();

      expect(nextDoc).toEqual(initialDoc);
      expect(nextState.tool.canLeave).toBe('ok');
      expect(nextState.counts.viewGestureCount).toBeGreaterThan(0);
      expect(nextState.camera).not.toEqual(initialState.camera);
    } finally {
      await driver.dispose();
    }
  });

  test('supports hover on mouse and pen and rejects palm touches while pen is active', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.activateTool(DUMMY_POINT_TOOL_ID);

      if (driver.supportsHover) {
        await driver.hover({ dx: 60, dy: -20 });
        const hoverState = await harness.readHarnessState();
        expect(hoverState.counts.lastHoverMm).toEqual({ x: 15, y: 5 });
        expect(hoverState.tool.canLeave).toBe('ok');
      }

      if (driver.sendPalmTouch) {
        await driver.hover({ dx: 0, dy: 0 });
        await driver.sendPalmTouch({ dx: 40, dy: -40 });
        const afterPalm = await harness.readHarnessState();
        expect(afterPalm.tool.canLeave).toBe('ok');
      }
    } finally {
      await driver.dispose();
    }
  });
});
