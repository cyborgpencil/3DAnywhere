import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';
import type { CameraState } from '@3da/core';

function positionChanged(a: CameraState, b: CameraState): boolean {
  return (
    a.position.x !== b.position.x || a.position.y !== b.position.y || a.position.z !== b.position.z
  );
}

function upChanged(a: CameraState, b: CameraState): boolean {
  return a.up.x !== b.up.x || a.up.y !== b.up.y || a.up.z !== b.up.z;
}

async function resetReady(page: Page): Promise<ReturnType<typeof createHarnessClient>> {
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.deactivateTool('discard');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
  return harness;
}

async function afterSnap(page: Page): Promise<void> {
  await page.waitForTimeout(400);
}

test.describe('UI sweep: every control works or is held', () => {
  test('later and held tools are disabled as expected', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expect(page.getByTestId('rail-construct')).toBeDisabled();
      await expect(page.getByTestId('rail-spline')).toBeDisabled();
      await expect(page.getByTestId('rail-move')).toBeDisabled();
      await expect(page.getByTestId('rail-rotate')).toBeDisabled();
      await expect(page.getByTestId('rail-scale')).toBeDisabled();
      await expect(page.getByTestId('rail-measure')).toBeDisabled();
      await expect(page.getByTestId('rail-node')).toBeEnabled();
      await expect(page.getByTestId('rail-select')).toBeEnabled();

      await page.getByTestId('rail-settings').click();
      await expect(page.getByTestId('settings-command-search')).toBeDisabled();
      await expect(page.getByTestId('settings-about')).toBeEnabled();
      await page.getByTestId('rail-settings').click();

      await page.getByTestId('mode-part').click();
      await afterSnap(page);
      await expect(page.getByTestId('rail-part-extrude')).toBeDisabled();
      for (const name of ['revolve', 'fillet', 'chamfer', 'hole', 'shell', 'boolean', 'pattern']) {
        await expect(page.getByTestId(`rail-part-${name}`)).toBeDisabled();
      }

      await page.getByTestId('bottom-tab-add').click();
      await expect(page.getByTestId('new-sketch-use-face')).toBeDisabled();
      await expect(page.getByTestId('new-sketch-add-plane')).toBeDisabled();
      await expect(page.getByTestId('new-sketch-plane-xy')).toBeEnabled();
    } finally {
      await driver.dispose();
    }
  });

  test('view tools change the camera and six fan buttons cover view actions', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      const start = (await harness.readHarnessState()).camera;

      await page.getByTestId('view-cube-zoom-in').click();
      const zoomedIn = (await harness.readHarnessState()).camera;
      expect(zoomedIn.zoom).not.toBe(start.zoom);

      await page.keyboard.press('-');
      const zoomedOut = (await harness.readHarnessState()).camera;
      expect(zoomedOut.zoom).toBe(start.zoom);

      await page.getByTestId('view-cube-roll-right').click();
      await afterSnap(page);
      const rolled = (await harness.readHarnessState()).camera;
      expect(upChanged(start, rolled)).toBe(true);

      await page.getByTestId('view-cube-iso').click();
      await afterSnap(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');

      await page.getByTestId('view-cube-face-front').click();
      await afterSnap(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Front/);

      await page.getByTestId('view-cube-look-at').click();
      await afterSnap(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

      await page.getByTestId('view-cube-face-front').click();
      await afterSnap(page);
      const offHome = (await harness.readHarnessState()).camera;
      await page.getByTestId('view-cube-home').click();
      await afterSnap(page);
      const atHome = (await harness.readHarnessState()).camera;
      expect(positionChanged(offHome, atHome)).toBe(true);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-view', /^Top/);
    } finally {
      await driver.dispose();
    }
  });

  test('Sketch / Part toggle switches modes and keeps Select active in Part mode', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      await resetReady(page);
      await expect(page.getByTestId('mode-sketch')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('mode-part')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Part 1 · Select');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-part-extrude')).toBeVisible();

      await page.getByTestId('mode-sketch').click();
      await expect(page.getByTestId('mode-sketch')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');
      await expect(page.getByTestId('rail-tool-sketch.line')).toBeVisible();
    } finally {
      await driver.dispose();
    }
  });

  test('pull tabs, SIZE/STR sliders, keyboard dialog flow, and desktop viewport fit work cleanly', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    try {
      const harness = await resetReady(page);
      await expect(page.getByTestId('rail-slider-size')).toHaveAttribute(
        'aria-label',
        'Node and glyph size',
      );
      await expect(page.getByTestId('rail-slider-str')).toHaveAttribute(
        'aria-label',
        'Snap strength',
      );

      await page.getByTestId('rail-pull-left').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('features-panel')).toHaveCount(0);

      await page.getByTestId('rail-tool-sketch.rect').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
        'data-tooltip',
        'Rectangle (R)',
      );
      const okBox = await page.getByTestId('tool-popup-apply').boundingBox();
      expect(okBox?.height ?? 0).toBeGreaterThanOrEqual(24);
      const labelPx = await page
        .getByTestId('tool-popup')
        .getByText('Width', { exact: true })
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
      expect(labelPx).toBeGreaterThanOrEqual(11);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('tool-popup')).toHaveCount(0);

      if (testInfo.project.name !== 'desktop-mouse') {
        await driver.tap({ dx: 0, dy: 0 });
        await page.waitForTimeout(450);
        await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
      }

      if (testInfo.project.name === 'desktop-mouse') {
        await page.getByTestId('rail-tool-sketch.rect').click();
        await driver.tap({ dx: 0, dy: 0 });
        await driver.tap({ dx: 120, dy: -80 });
        await page.getByTestId('tool-popup').focus();
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('status-pill')).toContainText('Applied');
        await page.keyboard.press('Escape');

        // 1. Ctrl+Z produces identical document to the Undo button, and redo works.
        await page.getByTestId('rail-undo').click();
        const docAfterUndoButton = await harness.readDocument();
        await page.getByTestId('rail-redo').click();
        expect(await harness.readDocument()).not.toEqual(docAfterUndoButton);
        await page.keyboard.press('Control+z');
        expect(await harness.readDocument()).toEqual(docAfterUndoButton);
        await page.keyboard.press('Control+y');
        expect(await harness.readDocument()).not.toEqual(docAfterUndoButton);
        await page.keyboard.press('Control+z');
        expect(await harness.readDocument()).toEqual(docAfterUndoButton);
        await page.keyboard.press('Control+Shift+Z');
        expect(await harness.readDocument()).not.toEqual(docAfterUndoButton);

        // Shortcuts stay off while typing in an editable field (except Esc).
        await page.getByTestId('rail-settings').click();
        await page.getByTestId('settings-rename').click();
        await expect(page.getByTestId('file-rename-input')).toBeFocused();
        const beforeRenameKey = await harness.readDocument();
        await page.keyboard.press('Control+z');
        expect(await harness.readDocument()).toEqual(beforeRenameKey);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('file-rename-dialog')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('settings-menu')).toHaveCount(0);

        // 2. Pointer shapes & hover tooltips (400 ms delay, disabled reason, Esc dismisses).
        await expect(page.getByTestId('app-canvas')).toHaveAttribute('data-cursor', 'default');
        const rectBtnBox = await page.getByTestId('rail-tool-sketch.rect').boundingBox();
        if (!rectBtnBox) throw new Error('Missing rect rail button box');
        await page.mouse.move(
          rectBtnBox.x + rectBtnBox.width / 2,
          rectBtnBox.y + rectBtnBox.height / 2,
        );
        await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
        await page.waitForTimeout(450);
        await expect(page.getByTestId('desktop-tooltip')).toContainText('Rectangle');
        await expect(page.getByTestId('desktop-tooltip')).toContainText('R');
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);

        const measureBox = await page.getByTestId('rail-measure').boundingBox();
        if (!measureBox) throw new Error('Missing measure rail button box');
        await page.mouse.move(
          measureBox.x + measureBox.width / 2,
          measureBox.y + measureBox.height / 2,
        );
        await page.waitForTimeout(450);
        await expect(page.getByTestId('desktop-tooltip')).toContainText('Measure: coming later');
        await page.keyboard.press('Escape');

        // 3. Right-click empty canvas (idle -> no Leave tool; active tool -> Leave tool shown) & glyph right-click.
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

        // Right-click a constraint glyph opens the phone hold Delete/Swap menu.
        const firstGlyph = page.locator('[data-testid^="constraint-icon-"]').first();
        await firstGlyph.click({ button: 'right' });
        await expect(page.getByTestId('constraint-delete-bubble')).toBeVisible();
        await driver.tap({ dx: 220, dy: -140 });

        // 4. Esc cancels mouse drag (node drag & view-cube drag) and restores state.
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
        await page.mouse.move(
          cubeBox.x + cubeBox.width / 2 + 80,
          cubeBox.y + cubeBox.height / 2 + 40,
          {
            steps: 6,
          },
        );
        await page.keyboard.press('Escape');
        await page.mouse.up({ button: 'left' });
        expect((await harness.readHarnessState()).camera).toEqual(camBeforeCube);

        // 5. Blender navigation: wheel zoom, Ctrl+wheel pinch zoom, left-drag on empty space never orbits.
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

        // 6. Focus ring (2 px turquoise) and dialog focus move/return.
        await page.getByTestId('rail-tool-sketch.rect').focus();
        await page.keyboard.press('Tab');
        const focusRing = await page.evaluate(() => {
          const el = document.activeElement;
          if (!(el instanceof HTMLElement)) return null;
          const s = getComputedStyle(el);
          return { width: s.outlineWidth, style: s.outlineStyle, color: s.outlineColor };
        });
        expect(focusRing).toEqual({ width: '2px', style: 'solid', color: 'rgb(46, 196, 198)' });

        await page.getByTestId('rail-tool-sketch.rect').click();
        const focusInDialog = await page.evaluate(() => {
          const dlg = document.activeElement?.closest('[data-testid="tool-popup"]');
          return dlg !== null;
        });
        expect(focusInDialog).toBe(true);

        // 7. Density, non-overlap at 752x835, 1024x640, 1280x720, and auto-scale at 2560x1600.
        const rectBtn1280 = await page.getByTestId('rail-tool-sketch.rect').boundingBox();
        expect(Math.round(rectBtn1280?.height ?? 0)).toBe(46);

        await expect(page.getByTestId('axis-triad')).toHaveCSS('pointer-events', 'none');
        await expect(page.getByTestId('axis-triad').locator('[data-axis="x"]')).toHaveAttribute(
          'stroke',
          '#e5534b',
        );
        await expect(page.getByTestId('axis-triad').locator('[data-axis="y"]')).toHaveAttribute(
          'stroke',
          '#57ab5a',
        );
        await expect(page.getByTestId('axis-triad').locator('[data-axis="z"]')).toHaveAttribute(
          'stroke',
          '#539bf5',
        );

        await page.getByTestId('popup-field-width').click();
        const checkBoxes = [
          'tool-popup',
          'rail-slider-size',
          'axis-triad',
          'rail-pull-left',
          'number-pad',
          'view-cube-card',
          'rail-slider-str',
          'rail-pull-right',
          'status-pill',
          'bottom-tabs',
        ];
        const origVp = page.viewportSize();
        for (const vp of [
          { width: 752, height: 835 },
          { width: 1024, height: 640 },
          { width: 1280, height: 720 },
          { width: 2560, height: 1600 },
        ]) {
          await page.setViewportSize(vp);
          const vpLabel = `${String(vp.width)}x${String(vp.height)}`;
          const boxes = await Promise.all(
            checkBoxes.map(async (id) => ({ id, box: await page.getByTestId(id).boundingBox() })),
          );
          for (let i = 0; i < boxes.length; i += 1) {
            const a = boxes[i];
            expect(a?.box).not.toBeNull();
            if (!a?.box) continue;
            expect(a.box.x, `${a.id} x >= 0 at ${vpLabel}`).toBeGreaterThanOrEqual(0);
            expect(a.box.y, `${a.id} y >= 0 at ${vpLabel}`).toBeGreaterThanOrEqual(0);
            expect(
              a.box.x + a.box.width,
              `${a.id} right <= ${String(vp.width)} at ${vpLabel}`,
            ).toBeLessThanOrEqual(vp.width);
            expect(
              a.box.y + a.box.height,
              `${a.id} bottom <= ${String(vp.height)} at ${vpLabel}`,
            ).toBeLessThanOrEqual(vp.height);
            for (let j = i + 1; j < boxes.length; j += 1) {
              const b = boxes[j];
              if (!b?.box) continue;
              const overlaps =
                a.box.x < b.box.x + b.box.width &&
                a.box.x + a.box.width > b.box.x &&
                a.box.y < b.box.y + b.box.height &&
                a.box.y + a.box.height > b.box.y;
              expect(overlaps, `${a.id} overlaps ${b.id} at ${vpLabel}`).toBe(false);
            }
          }
          const overflow = await page.evaluate(() => ({
            x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
          }));
          expect(overflow.x).toBeLessThanOrEqual(0);
          expect(overflow.y).toBeLessThanOrEqual(0);
        }
        await expect(page.getByTestId('app-shell')).toHaveAttribute('data-shell-scale', '1.5');
        const rectBtn2560 = await page.getByTestId('rail-tool-sketch.rect').boundingBox();
        expect(rectBtn2560?.height ?? 0).toBeGreaterThanOrEqual(68);
        await page.getByTestId('numpad-done').click();
        await page.keyboard.press('Escape');
        if (origVp) {
          await page.setViewportSize(origVp);
        }
      }
    } finally {
      await driver.dispose();
    }
  });
});
