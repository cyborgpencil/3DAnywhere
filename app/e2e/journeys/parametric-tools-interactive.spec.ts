import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { projectWorldToScreen } from '@3da/render';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type HarnessClient,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.PARAM_INTERACTIVE_SHOT_DIR ?? '';

async function saveShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOT_DIR, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function expectOkShapes(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(count);
}

async function pickEdgeOnTopFace(
  page: Page,
  startPx: { readonly x: number; readonly y: number },
): Promise<void> {
  await page.getByTestId('hole-pick-ref').click();
  await expect(page.getByTestId('hole-pick-ref')).toHaveAttribute('aria-pressed', 'true');

  let pickedEdge = false;
  for (let dy = 12; dy <= 160; dy += 8) {
    await page.mouse.click(startPx.x + 28, startPx.y + dy);
    const chipVisible = await page
      .getByTestId('hole-ref-chip')
      .isVisible()
      .catch(() => false);
    if (chipVisible) {
      const text = (await page.getByTestId('hole-ref-chip').textContent()) ?? '';
      if (text.includes('Edge')) {
        pickedEdge = true;
        break;
      }
      await page.getByTestId('hole-pick-ref').click();
    }
  }
  expect(pickedEdge).toBe(true);
}

async function topFaceCenterPx(
  page: Page,
  harness: HarnessClient,
): Promise<{ readonly x: number; readonly y: number }> {
  const snap = await harness.readHarnessState();
  const shape = snap.model?.shapes[0];
  const worldCanvas = await page.getByTestId('world-view-canvas').boundingBox();
  if (!shape || !worldCanvas) throw new Error('missing extruded shape or world-view-canvas');
  const box = shape.boundingBoxMm;
  const pt = projectWorldToScreen(
    {
      x: (box.min.x + box.max.x) / 2,
      y: (box.min.y + box.max.y) / 2,
      z: box.max.z,
    },
    snap.camera,
    { width: worldCanvas.width, height: worldCanvas.height },
  );
  return { x: worldCanvas.x + pt.x, y: worldCanvas.y + pt.y };
}

async function assertLeftOfFold(locator: Locator, maxRightPx = 376): Promise<void> {
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;
  expect(box.x + box.width).toBeLessThanOrEqual(maxRightPx);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric tools interactive ghost preview, tooltips, and Hole spacing/offset', () => {
  test('desktop-mouse: live ghost preview, unit-aware tooltips/help, and Hole spacing + default offset + Esc pick', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: false });
    await harness.startKernel();
    await waitForKernel(page);

    // Switch to Part mode and open Parametric Objects Library
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();

    // Library tab already renders a cyan live ghost preview before committing anything
    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
    await expect
      .poll(async () => Number((await canvas.getAttribute('data-tool-preview-meshes')) ?? '0'))
      .toBeGreaterThan(0);
    expect((await harness.readDocument()).parametricObjects ?? []).toHaveLength(0);

    // Select Parametric Enclosure -> Configure -> verify ghost badge + live extent change on W edit
    await page.getByTestId('param-addon-def-parametric-enclosure').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-ghost-badge')).toContainText('Live ghost');

    await expect
      .poll(async () => (await canvas.getAttribute('data-tool-preview-extent')) ?? '')
      .not.toBe('');
    const initialExtent = await canvas.getAttribute('data-tool-preview-extent');

    const wInput = page.getByTestId('param-addon-field-W');
    await wInput.fill('980');
    await wInput.blur();
    await expect
      .poll(async () => await canvas.getAttribute('data-tool-preview-extent'))
      .not.toBe(initialExtent);
    expect((await harness.readDocument()).parametricObjects ?? []).toHaveLength(0);

    // Desktop hover tooltip (~400 ms delay) & unit-synced ? help popover
    const wHelpBtn = page.getByTestId('param-help-W');
    await wInput.hover();
    await expect(page.getByTestId('desktop-tooltip')).toBeVisible({ timeout: 3000 });
    await wHelpBtn.click();
    await expect(page.getByTestId('opt-help-popover')).toBeVisible();
    await expect(page.getByTestId('opt-help-popover')).toContainText('mm');

    // Toggle mm -> in live without closing Parametric Objects
    const railToggle = page.getByTestId('rail-units-toggle');
    await railToggle.click();
    await expect(railToggle).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('opt-help-popover')).toContainText('in');
    await saveShot(page, 'app-01-desktop-ghost-tooltip.png');

    await railToggle.click();
    await expect(railToggle).toHaveAttribute('data-unit', 'mm');

    // Close without generating removes the ghost preview cleanly
    await page.getByTestId('param-addon-close').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
    expect((await harness.readDocument()).parametricObjects ?? []).toHaveLength(0);

    // Open Bolt directly via Part › More › Bolt…, preview ghost, and Generate to solidify
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-bolt').click();
    await expect(canvas).toHaveAttribute('data-tool-preview', 'add');
    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-tool-preview', 'none');
    await expectOkShapes(harness, 1);
    expect((await harness.readDocument()).parametricObjects ?? []).toHaveLength(1);

    // Reset to a clean solid plate (120x80 mm) to verify Hole spacing, default offset & Esc pick
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -160, dy: 120 });
    await driver.tap({ dx: 160, dy: -120 });
    await page.getByTestId('popup-field-width').click();
    await enterNumericValue(page, driver.kind, '120', 'next');
    await enterNumericValue(page, driver.kind, '80', 'done');
    await page.getByTestId('tool-popup-apply').click();

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').click();
    await expectOkShapes(harness, 1);

    // Open Hole tool and click top face center
    await page.getByTestId('rail-part-hole').click();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    const topDesktopPx = await topFaceCenterPx(page, harness);
    await page.mouse.click(topDesktopPx.x, topDesktopPx.y);
    await expect(page.getByTestId('hole-point-chip-0')).toBeVisible();

    // Sensible Offset default visible immediately (2x 6.4 mm diameter = 12.80 mm)
    await expect(page.getByTestId('hole-ref-offset')).toContainText('12.80 mm');

    // Help popover on Hole Spacing option
    await page.getByTestId('hole-help-hole-spacing').click();
    await expect(page.getByTestId('opt-help-popover')).toBeVisible();
    await expect(page.getByTestId('opt-help-popover')).toContainText('Center-to-center');
    await page.getByTestId('opt-help-close').click();

    // Set Count = 3 and overlapping Spacing = 4 mm -> warning + red dim badge
    await page.getByTestId('hole-count').click();
    await page.keyboard.press('Backspace');
    await page.keyboard.type('3');
    await page.keyboard.press('Tab');

    await page.getByTestId('hole-spacing').click();
    await page.keyboard.type('4');
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('hole-spacing-warning')).toBeVisible();
    await expect(page.getByTestId('hole-spacing-dim-line')).toBeVisible();
    await expect(page.getByTestId('hole-spacing-dim-badge')).toContainText('4.00 mm');

    // Clear overlap by setting Spacing = 14 mm
    await page.getByTestId('hole-spacing').click();
    await page.keyboard.type('14');
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('hole-spacing-warning')).toHaveCount(0);
    await expect(page.getByTestId('hole-spacing-dim-badge')).toContainText('14.00 mm');

    // Pick reference -> Esc exits pick mode first without closing Hole panel
    await page.getByTestId('hole-pick-ref').click();
    await expect(page.getByTestId('hole-pick-ref')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('hole-pick-ref')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('hole-panel')).toBeVisible();

    // Pick an edge reference on canvas -> chip + highlight + offset callout badge
    await pickEdgeOnTopFace(page, topDesktopPx);
    await expect(page.getByTestId('hole-ref-chip')).toContainText('Edge');
    await expect(page.getByTestId('hole-ref-highlight')).toBeVisible();
    await expect(page.getByTestId('hole-ref-offset-badge')).toBeVisible();
    await saveShot(page, 'app-02-desktop-hole-spacing-ref.png');

    // Toggle mm -> in live on Hole panel and badges
    await railToggle.click();
    await expect(page.getByTestId('hole-ref-offset')).toContainText('in');
    await expect(page.getByTestId('hole-spacing-dim-badge')).toContainText('in');
    await railToggle.click();

    await page.getByTestId('hole-apply').click();
    await expect(page.getByTestId('hole-panel')).toHaveCount(0);
    await expectOkShapes(harness, 1);
    const doc = await harness.readDocument();
    const comp = doc.nodes[doc.activeComponentId];
    expect(comp?.kind).toBe('component');
    if (comp?.kind === 'component') {
      const holeFeature = comp.features.find((f) => f.kind === 'hole');
      expect(holeFeature?.kind).toBe('hole');
      if (holeFeature?.kind === 'hole') {
        expect(holeFeature.pointsMm.length).toBe(3);
      }
    }
    expect(errors).toEqual([]);
  });

  test('inner-screen-touch: crease-safe 44px help popovers, live ghost preview, and Hole spacing', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    // Open Parametric Objects -> Bolt -> Configure
    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-part').tap();
    await page.getByTestId('rail-part-more').tap();
    await page.getByTestId('part-more-param-addon').tap();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await assertLeftOfFold(page.getByTestId('param-addon-panel'), 360);

    const canvas = page.getByTestId('world-view-canvas');
    await expect(canvas).toHaveAttribute('data-tool-preview', 'add');

    await page.getByTestId('param-addon-def-l-bracket').tap();
    await page.getByTestId('param-addon-configure').tap();

    // Touch ? help button must meet >= 44px touch target & open popover safely left of 376px fold
    const legAHelp = page.getByTestId('param-help-legA');
    const helpBox = await legAHelp.boundingBox();
    expect(helpBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(helpBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await legAHelp.tap();
    const popover = page.getByTestId('opt-help-popover');
    await expect(popover).toBeVisible();
    await assertLeftOfFold(popover, 360);
    await saveShot(page, 'app-03-inner-ghost-tooltip.png');

    await page.getByTestId('opt-help-close').tap();
    await page.getByTestId('param-addon-close').tap();
    await expect(canvas).toHaveAttribute('data-tool-preview', 'none');

    // Seed solid block & open Hole on inner screen
    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-sketch').tap();
    await page.getByTestId('rail-tool-sketch.rect').tap();
    await driver.tap({ dx: -90, dy: 70 });
    await driver.tap({ dx: 90, dy: -70 });
    await page.getByTestId('tool-popup-apply').tap();

    await page.getByTestId('mode-dropdown').tap();
    await page.getByTestId('mode-part').tap();
    await page.getByTestId('rail-part-extrude').tap();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled();
    await page.getByTestId('extrude-apply').tap();
    await expectOkShapes(harness, 1);

    await page.getByTestId('rail-part-hole').tap();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    await assertLeftOfFold(page.getByTestId('hole-panel'), 360);

    const topInnerPx = await topFaceCenterPx(page, harness);
    await page.touchscreen.tap(topInnerPx.x, topInnerPx.y);
    await expect(page.getByTestId('hole-point-chip-0')).toBeVisible();
    await expect(page.getByTestId('hole-ref-offset')).toContainText('12.80 mm');

    // Use touch NumPad to set Count = 2 and overlapping Spacing = 5 mm
    await page.getByTestId('hole-count').tap();
    await page.getByTestId('numpad-key-2').tap();
    await page.getByTestId('numpad-done').tap();
    await page.getByTestId('hole-spacing').tap();
    await page.getByTestId('numpad-key-5').tap();
    await page.getByTestId('numpad-done').tap();
    await expect(page.getByTestId('hole-spacing-warning')).toBeVisible();
    await saveShot(page, 'app-04-inner-hole-spacing.png');

    await page.getByTestId('hole-cancel').tap();
    expect(errors).toEqual([]);
  });
});
