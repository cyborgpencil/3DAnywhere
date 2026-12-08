import { expect, test, type Page } from '@playwright/test';
import { DUMMY_POINT_TOOL_ID } from '@3da/core';
import {
  createHarnessClient,
  createInputDriver,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';

async function verifyDesktopInputBehavior(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');

  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();

  // Pointer shapes (default, crosshair, grab) and empty-canvas right-click menus.
  await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-cursor', 'default');
  const canvasBox = await page.getByTestId('app-canvas').boundingBox();
  if (!canvasBox) throw new Error('Missing canvas box');
  const cx = canvasBox.x + canvasBox.width / 2;
  const cy = canvasBox.y + canvasBox.height / 2;

  await page.mouse.click(cx + 220, cy - 140, { button: 'right' });
  await expect(page.getByTestId('canvas-context-menu')).toBeVisible();
  await expect(page.getByTestId('canvas-ctx-leave-tool')).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('canvas-context-menu')).toHaveCount(0);

  await page.keyboard.press('r');
  await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-cursor', 'crosshair');
  await page.mouse.click(cx + 220, cy - 140, { button: 'right' });
  await expect(page.getByTestId('canvas-ctx-leave-tool')).toBeVisible();
  await page.getByTestId('canvas-ctx-leave-tool').click();
  await expect(page.getByTestId('tool-popup')).toHaveCount(0);

  // Right-click a constraint glyph opens the Delete / Swap menu.
  const firstGlyph = page.locator('[data-testid^="constraint-icon-"]').first();
  await firstGlyph.click({ button: 'right' });
  await expect(page.getByTestId('constraint-delete-bubble')).toBeVisible();
  await driver.tap({ dx: 220, dy: -140 });

  // Esc cancels mouse node drag and view-cube drag and restores state.
  await driver.hover({ dx: 0, dy: 0 });
  await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-cursor', 'grab');
  await driver.tap({ dx: 0, dy: 0 });
  const docBeforeDrag = await harness.readDocument();
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(cx + 80, cy - 80, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up({ button: 'left' });
  expect(await harness.readDocument()).toEqual(docBeforeDrag);

  const cubeBox = await page.getByTestId('view-cube').boundingBox();
  if (!cubeBox) throw new Error('Missing view cube box');
  const camBeforeCube = (await harness.readHarnessState()).camera;
  await page.mouse.move(cubeBox.x + cubeBox.width / 2, cubeBox.y + cubeBox.height / 2);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(cubeBox.x + cubeBox.width / 2 + 80, cubeBox.y + cubeBox.height / 2 + 40, {
    steps: 6,
  });
  await page.keyboard.press('Escape');
  await page.mouse.up({ button: 'left' });
  expect((await harness.readHarnessState()).camera).toEqual(camBeforeCube);

  // Blender navigation: left-drag on empty space never orbits; wheel & Ctrl+wheel zoom.
  const camBeforeEmptyDrag = (await harness.readHarnessState()).camera;
  await driver.drag({ dx: 220, dy: -140 }, { dx: 300, dy: -60 }, 6);
  expect((await harness.readHarnessState()).camera).toEqual(camBeforeEmptyDrag);
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

  await page.mouse.move(cx + 220, cy - 140);
  await page.mouse.wheel(0, -180);
  const camAfterWheel = (await harness.readHarnessState()).camera;
  expect(camAfterWheel.zoom).toBeGreaterThan(camBeforeEmptyDrag.zoom);

  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Control');
  const camAfterPinch = (await harness.readHarnessState()).camera;
  expect(camAfterPinch.zoom).toBeGreaterThan(camAfterWheel.zoom);
}

test.describe('Input parity harness across mouse, touch, and pen', () => {
  test('keeps pan/zoom, hover/palm rejection, and desktop pointer/context/Blender input working across drivers', async ({
    page,
  }, testInfo) => {
    await gotoApp(page);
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

      // Reset to default camera before checking exact hover coordinates (15, 5) mm.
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

      if (testInfo.project.name !== 'desktop-mouse') {
        await harness.deactivateTool('discard');
        await driver.tap({ dx: 0, dy: 0 });
        await page.waitForTimeout(450);
        await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
      } else {
        await verifyDesktopInputBehavior(page, driver, harness);
      }
    } finally {
      await driver.dispose();
    }
  });
});
