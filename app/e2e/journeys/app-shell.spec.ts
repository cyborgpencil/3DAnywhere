import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  expectV2Screenshot,
  type HarnessClient,
  type InputDriver,
  gotoApp,
} from '../drivers';

async function verifyDesktopEditExtras(page: Page, harness: HarnessClient): Promise<void> {
  const canvas = page.getByTestId('app-canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Missing canvas box');
  const x = box.x + box.width * 0.5;
  const y = box.y + 96;
  await page.mouse.click(x, y);

  await page.keyboard.press('F1');
  await expect(page.getByTestId('shortcut-help')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('shortcut-help')).toHaveCount(0);

  await page.keyboard.press('k');
  await expect(page.getByTestId('status-pill')).toContainText('Construct: click a sketch entity');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('status-pill')).toContainText('Select');

  await page.keyboard.press('Shift+S');
  await expect(page.getByTestId('snap-active-dot')).toHaveCount(0);
  await page.keyboard.press('Shift+S');
  await expect(page.getByTestId('snap-active-dot')).toBeVisible();

  await page.keyboard.press('Shift+G');
  await page.getByTestId('rail-snap').click();
  await expect(page.getByTestId('snap-type-grid')).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+G');

  await page.mouse.move(x, y);
  await expect(page.getByTestId('cursor-readout')).toBeVisible();

  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.getByTestId('canvas-ctx-paste')).toBeVisible();
  await expect(page.getByTestId('canvas-ctx-toggle-grid')).toBeVisible();
  await expect(page.getByTestId('canvas-ctx-fit-all')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 80, y + 40);
  await expect(page.getByTestId('sketch-select-box')).toHaveAttribute('data-mode', 'inside');
  await page.mouse.move(x - 80, y + 30);
  await expect(page.getByTestId('sketch-select-box')).toHaveAttribute('data-mode', 'crossing');
  await page.mouse.up();
  await expect(page.getByTestId('sketch-select-box')).toHaveCount(0);

  await page.getByTestId('rail-settings').click();
  await expect(page.getByTestId('settings-units')).toContainText('Units: mm');
  await page.getByTestId('settings-units').click();
  await expect(page.getByTestId('settings-units')).toContainText('Units: in');
  await page.getByTestId('settings-units').click();
  await page.keyboard.press('Escape');

  await page.keyboard.press('Escape');
  const before = await harness.readDocument();
  const sketchId = before.activeSketchId;
  const beforeNode = sketchId ? before.nodes[sketchId] : undefined;
  const beforeCount =
    beforeNode && 'entities' in beforeNode ? Object.keys(beforeNode.entities).length : 0;
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+D');
  const after = await harness.readDocument();
  const afterNode = sketchId ? after.nodes[sketchId] : undefined;
  const afterCount =
    afterNode && 'entities' in afterNode ? Object.keys(afterNode.entities).length : 0;
  expect(afterCount).toBeGreaterThan(beforeCount);
}

/** Mirrors `computeShellScale` in packages/ui/src/shell/layout.ts. */
function shellScaleFor(vp: { width: number; height: number }): string {
  if (vp.width <= 1600 || vp.height <= 960) return '1';
  const raw = Math.min(vp.width / 1600, vp.height / 960);
  return String(Math.round(Math.min(1.5, Math.max(1, raw)) * 100) / 100);
}

type NamedBox = { id: string; box: { x: number; y: number; width: number; height: number } | null };

/**
 * Bounding boxes of the named test ids after a viewport change has fully landed. The shell scale
 * comes from a ResizeObserver, so it re-renders a frame or more after `setViewportSize` (on a slow
 * runner at 2560x1600 the first frame is still blank ~90 ms later); reading the boxes straight away
 * measured that half-applied layout and flaked. Wait for the scale to match the viewport, then for
 * two identical reads in a row.
 */
async function settledBoxes(page: Page, ids: string[], scale: string): Promise<NamedBox[]> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-shell-scale', scale);
  const read = async (): Promise<NamedBox[]> =>
    Promise.all(ids.map(async (id) => ({ id, box: await page.getByTestId(id).boundingBox() })));
  let prev = JSON.stringify(await read());
  let latest: NamedBox[] = [];
  await expect
    .poll(
      async () => {
        await page.waitForTimeout(100);
        latest = await read();
        const now = JSON.stringify(latest);
        const same = now === prev;
        prev = now;
        return same;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return latest;
}

async function verifyDesktopShell(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<void> {
  // Typing suppression (shortcuts off in editable fields, Esc closes dialogs).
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

  // 400 ms hover tooltips with shortcut badge & disabled reason, dismissed by Esc.
  const rectBtnBox = await page.getByTestId('rail-tool-sketch.rect').boundingBox();
  if (!rectBtnBox) throw new Error('Missing rect rail button box');
  await page.mouse.move(rectBtnBox.x + rectBtnBox.width / 2, rectBtnBox.y + rectBtnBox.height / 2);
  await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
  await page.waitForTimeout(450);
  await expect(page.getByTestId('desktop-tooltip')).toContainText('Rectangle');
  await expect(page.getByTestId('desktop-tooltip')).toContainText('R');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);

  const measureBox = await page.getByTestId('rail-measure').boundingBox();
  if (!measureBox) throw new Error('Missing measure rail button box');
  await page.mouse.move(measureBox.x + measureBox.width / 2, measureBox.y + measureBox.height / 2);
  await page.waitForTimeout(450);
  await expect(page.getByTestId('desktop-tooltip')).toContainText('Measure');
  await expect(page.getByTestId('desktop-tooltip')).toContainText('M');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-search')).toBeVisible();
  await page.getByTestId('command-search-input').fill('Fit');
  await page.getByTestId('command-search-item-view.fitAll').click();
  await expect(page.getByTestId('command-search')).toHaveCount(0);

  // 2 px turquoise focus ring & dialog focus/Enter commit.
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
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await expect(page.getByTestId('rail-tool-sketch.rect')).toHaveAttribute(
    'data-tooltip',
    'Rectangle (R)',
  );
  const focusInDialog = await page.evaluate(
    () => document.activeElement?.closest('[data-testid="tool-popup"]') !== null,
  );
  expect(focusInDialog).toBe(true);
  const okBox = await page.getByTestId('tool-popup-apply').boundingBox();
  expect(okBox?.height ?? 0).toBeGreaterThanOrEqual(24);
  const labelPx = await page
    .getByTestId('tool-popup')
    .getByText('Width', { exact: true })
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  expect(labelPx).toBeGreaterThanOrEqual(11);

  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('status-pill')).toContainText('Applied');
  await page.keyboard.press('Escape');

  // Density at 1280x720, non-overlap across viewports, and 1.5x scale at 2560x1600.
  const rectBtn1280 = await page.getByTestId('rail-tool-sketch.rect').boundingBox();
  expect(Math.round(rectBtn1280?.height ?? 0)).toBe(46);

  // Desktop hidden number pad: keyboard math/Tab/Esc, keypad toggle button, and per-dialog persistence.
  await page.getByTestId('rail-tool-sketch.rect').click();
  await page.getByTestId('popup-field-width').click();
  await expect(page.getByTestId('number-pad')).toHaveCount(0);
  await expect(page.getByTestId('popup-input-width')).toBeFocused();
  const keypadBtn = page.getByTestId('field-keypad-toggle');
  await expect(keypadBtn).toBeVisible();
  await expect(keypadBtn).toHaveAttribute('aria-label', 'Show number pad');
  await expect(keypadBtn).toHaveAttribute('data-tooltip', 'Show number pad');
  const keypadBox = await keypadBtn.boundingBox();
  expect(keypadBox?.width ?? 0).toBeGreaterThanOrEqual(24);
  expect(keypadBox?.height ?? 0).toBeGreaterThanOrEqual(24);

  await page.keyboard.type('20+5');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('popup-field-width')).toContainText('25.00');
  await expect(page.getByTestId('popup-input-height')).toBeFocused();
  await expect(page.getByTestId('number-pad')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('popup-input-height')).toHaveCount(0);
  await expect(page.getByTestId('tool-popup')).toBeVisible();

  await page.getByTestId('popup-field-width').click();
  await expect(page.getByTestId('number-pad')).toHaveCount(0);
  await page.getByTestId('field-keypad-toggle').click();
  await expect(page.getByTestId('number-pad')).toBeVisible();
  await page.getByTestId('field-keypad-toggle').click();
  await expect(page.getByTestId('number-pad')).toHaveCount(0);
  await expect(page.getByTestId('popup-input-width')).toBeFocused();

  await page.getByTestId('field-keypad-toggle').click();
  await expect(page.getByTestId('number-pad')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('number-pad')).toHaveCount(0);
  await expect(page.getByTestId('popup-input-width')).toBeFocused();

  await page.getByTestId('field-keypad-toggle').click();
  await expect(page.getByTestId('number-pad')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('popup-input-height')).toBeFocused();
  await expect(page.getByTestId('number-pad')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('popup-input-startX')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('popup-input-startY')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('popup-input-width')).toBeFocused();
  await expect(page.getByTestId('number-pad')).toBeVisible();

  const checkBoxes = [
    'tool-popup',
    'axis-triad',
    'rail-pull-left',
    'number-pad',
    'view-cube-card',
    'rail-slider-right',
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
    const boxes = await settledBoxes(page, checkBoxes, shellScaleFor(vp));
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i];
      expect(a?.box).not.toBeNull();
      if (!a?.box) continue;
      expect(a.box.x, `${a.id} x >= 0 at ${vpLabel}`).toBeGreaterThanOrEqual(0);
      expect(a.box.y, `${a.id} y >= 0 at ${vpLabel}`).toBeGreaterThanOrEqual(0);
      expect(a.box.x + a.box.width, `${a.id} right at ${vpLabel}`).toBeLessThanOrEqual(vp.width);
      expect(a.box.y + a.box.height, `${a.id} bottom at ${vpLabel}`).toBeLessThanOrEqual(vp.height);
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
  await page.getByTestId('tool-popup-cancel').click();
  await page.keyboard.press('Escape');
  if (origVp) {
    await page.setViewportSize(origVp);
  }
  await verifyDesktopEditExtras(page, harness);
}

test('loads the built PWA app shell with v2 chrome, About/licence, and desktop layout', async ({
  page,
  request,
}, testInfo) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  await gotoApp(page);
  await expect(page).toHaveTitle('3DAnywhere');

  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);

  try {
    const shell = page.getByTestId('app-shell');
    const canvas = page.getByTestId('app-canvas');
    await expect(shell).toBeVisible();
    await expect(canvas).toBeVisible();
    await expect(shell).toHaveCSS('background-color', 'rgb(27, 30, 33)');
    await expect(canvas).toHaveCSS('background-color', 'rgb(27, 30, 33)');
    await expect(canvas).toHaveCSS('touch-action', 'none');

    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (viewport && box) {
      expect(box.width).toBe(viewport.width);
      expect(box.height).toBe(viewport.height);
    }

    await expect(page.getByTestId('update-prompt')).toHaveCount(0);

    const manifestResponse = await request.get('/manifest.webmanifest');
    expect(manifestResponse.status()).toBe(200);
    const manifest = (await manifestResponse.json()) as {
      name?: string;
      display?: string;
      background_color?: string;
      theme_color?: string;
    };
    expect(manifest.name).toBe('3DAnywhere');
    expect(manifest.display).toBe('standalone');
    expect(manifest.background_color).toBe('#1b1e21');
    expect(manifest.theme_color).toBe('#1b1e21');

    const swResponse = await request.get('/sw.js');
    expect(swResponse.status()).toBe(200);

    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.deactivateTool('discard');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');

    await expectV2Screenshot(page, 'shell-sketch-empty.png');

    // Step 3c shell controls, axis triad, sliders, pull tabs, and mode toggle.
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
    await expect(page.getByTestId('rail-slider-size')).toHaveCount(0);
    await expect(page.getByTestId('rail-slider-right')).toHaveAttribute(
      'aria-label',
      'Snap strength',
    );
    await expect(page.getByTestId('rail-slider-right')).toHaveAttribute(
      'data-slider-param',
      'snap',
    );
    await page.getByTestId('rail-pull-left').click();
    await expect(page.getByTestId('features-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('features-panel')).toHaveCount(0);

    await page.getByTestId('mode-dropdown').click();

    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('mode-dropdown')).toHaveText('Part');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    // Entering Part starts the 3D engine; the pill reads "Starting 3D engine…" until it is up, which
    // can take far longer than 5 s on a loaded machine (the default-workers flake), so wait for it.
    await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Part 1 · Select', {
      timeout: 120_000,
    });
    await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('rail-part-extrude')).toBeVisible();
    // The old "No bodies yet" popup is removed (2026-12-08): an empty Part view shows no card.
    await expect(page.getByTestId('part-empty-state')).toHaveCount(0);

    if (testInfo.project.name === 'desktop-mouse') {
      // Fix #7: Features panel must not overlap SelectionBar at 1280x720.
      await page.getByTestId('rail-pull-left').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      const featBox = await page.getByTestId('features-panel').boundingBox();
      const selBox = await page.getByTestId('selection-bar').boundingBox();
      if (featBox && selBox) {
        expect(featBox.x + featBox.width).toBeLessThanOrEqual(selBox.x);
      }
      await page.keyboard.press('Escape');
    }

    await page.getByTestId('mode-dropdown').click();

    await page.getByTestId('mode-sketch').click();
    await expect(page.getByTestId('mode-dropdown')).toHaveText('Sketch');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch · Select');
    await expect(page.getByTestId('status-pill')).toHaveCSS('user-select', 'none');
    await expect(page.getByTestId('rail-new-sketch')).toBeVisible();

    // Re-enter Sketch 1 via bottom contextual action, then snap Top view onto Sketch 1 and check Settings Item 11.
    await page.getByTestId('bottom-ctx-action-0').click();
    await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');
    await page.getByTestId('view-cube-face-top').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');

    // Step 7 About & licence summary + Show grid toggle (default ON).
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await expect(page.getByTestId('settings-locked-view-grid')).toContainText('ON');
    await page.getByTestId('settings-locked-view-grid').click();
    await expect(page.getByTestId('settings-locked-view-grid')).toContainText('OFF');
    await page.getByTestId('settings-locked-view-grid').click();
    await expect(page.getByTestId('settings-locked-view-grid')).toContainText('ON');
    await page.getByTestId('settings-about').click();
    await expect(page.getByTestId('about-dialog')).toBeVisible();
    await expect(page.getByTestId('about-dialog')).toContainText('LGPL-2.1');
    await page.getByTestId('about-close').click();
    await expect(page.getByTestId('about-dialog')).toHaveCount(0);
    if (await page.getByTestId('settings-menu').isVisible()) {
      await page.getByTestId('rail-settings').click();
    }
    // Second tap on locked TOP face unlocks so status pill shows Sketch 1 · Select again.
    await page.getByTestId('view-cube-face-top').click();
    await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');

    if (testInfo.project.name === 'desktop-mouse') {
      // Fix #5 (C46): Snap menu opens beside right-rail Snap button.
      await page.getByTestId('rail-snap').click();
      await expect(page.getByTestId('snap-menu')).toBeVisible();
      const snapMenuBox = await page.getByTestId('snap-menu').boundingBox();
      const snapBtnBox = await page.getByTestId('rail-snap').boundingBox();
      if (snapMenuBox && snapBtnBox) {
        expect(snapMenuBox.x + snapMenuBox.width).toBeLessThanOrEqual(snapBtnBox.x);
        expect(snapMenuBox.x).toBeGreaterThan(400);
      }
      await page.keyboard.press('Escape');
      await verifyDesktopShell(page, driver, harness);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await driver.dispose();
  }
});
