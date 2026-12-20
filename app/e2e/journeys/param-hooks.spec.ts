import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.HOOK_SHOT_DIR ?? '';

function hooksEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramHooks', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

async function saveHookShot(page: Page, name: string): Promise<void> {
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

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Hook Phase 1A + 1B + 2 journey', () => {
  test('desktop: hidden by default behind paramHooks flag, generates asymmetric flat & round-wire hooks when enabled', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: opt-out URL hides Parametric Hook card (paramHooks default-ON since Q-269)
    await gotoApp(page, hooksEnabledEntryPath().replace('flag-paramHooks=1', 'flag-paramHooks=0'));
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-hook')).toHaveCount(0);

    // Enabled via ?flag-paramHooks=1
    await gotoApp(page, hooksEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-hook')).toHaveCount(1);

    await page.getByTestId('param-addon-def-hook').click();
    await page.getByTestId('param-addon-configure').click();

    // Live ghost callouts default ON + plain-language preset tooltips
    await expect(page.getByTestId('hook-show-callouts')).toBeChecked();
    await expect(page.getByTestId('hook-ghost-callout-overlay')).toBeVisible();
    await expect(page.getByTestId('hook-callout-spine')).toContainText('Spine:');
    await expect(page.getByTestId('hook-callout-stock-thickness')).toContainText('Thick:');
    await expect(page.getByTestId('hook-callout-stock-width')).toContainText('Width:');
    await expect(page.getByTestId('hook-callout-endA-radius')).toContainText('End A R:');
    await expect(page.getByTestId('hook-callout-endA-sweep')).toContainText('End A sweep:');
    await expect(page.getByTestId('hook-callout-endA-mouth')).toContainText('End A mouth:');
    await expect(page.getByTestId('hook-callout-endA-tip')).toContainText('End A tip:');

    const shelfPresetTip = await page
      .getByTestId('param-addon-preset-square-shelf-s')
      .getAttribute('data-tooltip');
    expect(shelfPresetTip ?? '').not.toMatch(/apply .* preset values/i);
    expect(shelfPresetTip ?? '').toContain('square loops');

    // Active-field highlight on focus/hover + plain-language ? help popover
    await page.getByTestId('param-addon-field-endARadius').focus();
    await expect(page.getByTestId('hook-callout-endA-radius')).toHaveAttribute(
      'data-active',
      'true',
    );
    await page.getByTestId('param-help-endAOpening').click();
    await expect(page.getByTestId('opt-help-popover')).toContainText(
      'Open gap between the End A hook tip',
    );
    await expect(page.getByTestId('hook-callout-endA-mouth')).toHaveAttribute(
      'data-active',
      'true',
    );
    await saveHookShot(page, 'app-param-hooks-callouts-tooltips-01-desktop-round.png');
    await page.getByTestId('opt-help-close').click();

    await page.getByTestId('param-addon-preset-c-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('C-style');
    await page.getByTestId('param-addon-field-endBAngleDeg').fill('90');
    await expect(page.getByTestId('param-addon-summary')).toContainText('twisted');
    await expect(page.getByTestId('param-addon-preset-s-hook')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-c-hook')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-j-hook')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-double-j')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-round-s-hook')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-square-shelf-s')).toBeVisible();
    await expect(page.getByTestId('param-addon-preset-rect-frame-c')).toBeVisible();

    // Test Square-over-bar / Shelf S-Hook and Rectangular-frame C-Hook presets + conditional fields
    await page.getByTestId('param-addon-preset-square-shelf-s').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Square');
    await expect(page.getByTestId('param-addon-field-endAShape')).toHaveValue('square');
    await expect(page.getByTestId('param-addon-field-endAInnerSize')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-endACornerRadius')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-endARadius')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-ghost-badge')).toBeVisible();
    await expect(page.getByTestId('hook-callout-endA-size')).toContainText('End A size:');
    await expect(page.getByTestId('hook-callout-endA-corner')).toContainText('corner R:');
    await expect(page.getByTestId('hook-callout-endA-sweep')).toHaveCount(0);
    await page.getByTestId('param-addon-preset-square-shelf-s').hover();
    await page.waitForTimeout(500);
    await saveHookShot(page, 'app-param-hooks-callouts-tooltips-02-desktop-square.png');

    // Invalid oversized corner radius shows inline validation error while keeping form active
    await page.getByTestId('param-addon-field-endACornerRadius').fill('15');
    await page.getByTestId('param-addon-field-endACornerRadius').blur();
    await expect(page.getByTestId('param-addon-validation-error')).toContainText('corner radius');
    await page.getByTestId('param-addon-field-endACornerRadius').fill('2');
    await page.getByTestId('param-addon-field-endACornerRadius').blur();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Square');

    await page.getByTestId('param-addon-preset-rect-frame-c').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('C-style');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Rect');
    await expect(page.getByTestId('param-addon-field-endAInnerWidth')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-endAInnerDepth')).toBeVisible();
    await expect(page.getByTestId('hook-callout-endA-width')).toContainText('End A W:');
    await expect(page.getByTestId('hook-callout-endA-depth')).toContainText('End A D:');

    // Mixed Round + Rectangle end generation
    await page.getByTestId('param-addon-field-endAShape').selectOption('round');
    await expect(page.getByTestId('param-addon-field-endARadius')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-endAInnerWidth')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-endBShape')).toHaveValue('rectangle');
    await saveHookShot(page, 'app-param-hooks-callouts-tooltips-03-desktop-rect-mixed.png');

    // Toggle Show callouts OFF and back ON
    await page.getByTestId('hook-show-callouts').uncheck();
    await expect(page.getByTestId('hook-ghost-callout-overlay')).toHaveCount(0);
    await page.getByTestId('hook-show-callouts').check();
    await expect(page.getByTestId('hook-ghost-callout-overlay')).toBeVisible();

    // Test C-Hook preset and Double J-Hook preset
    await page.getByTestId('param-addon-preset-c-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('C-style');
    await expect(page.getByTestId('param-addon-field-endADirection')).toHaveValue('left');
    await expect(page.getByTestId('param-addon-field-endBDirection')).toHaveValue('left');
    await expect(page.getByTestId('param-addon-slider-endBAngleDeg')).toBeVisible();

    await page.getByTestId('param-addon-preset-double-j').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Double J-style');

    // Test independent End B angle (90 deg) + Left direction -> twisted solid
    await page.getByTestId('param-addon-preset-c-hook').click();
    await page.getByTestId('param-addon-field-endBAngleDeg').fill('90');
    await expect(page.getByTestId('param-addon-summary')).toContainText('twisted');

    // Test switching to J-Hook preset then Round Wire S-Hook preset
    await page.getByTestId('param-addon-preset-j-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('J-style');
    await expect(page.getByTestId('param-addon-field-stockWidth')).toBeEnabled();
    await expect(page.getByTestId('param-addon-field-edgeFillet')).toBeEnabled();

    await page.getByTestId('param-addon-preset-round-s-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('round wire');
    await expect(page.getByTestId('param-addon-field-stockShape')).toHaveValue('round');
    await expect(page.getByTestId('param-addon-field-stockWidth')).toBeDisabled();
    await expect(page.getByTestId('param-addon-field-edgeFillet')).toBeDisabled();
    await expect(page.getByTestId('hook-callout-stock-width')).toHaveCount(0);
    await expect(page.getByTestId('hook-callout-stock-thickness')).toContainText('Wire Ø:');

    await page.getByTestId('param-addon-field-endADirection').selectOption('left');
    await page.getByTestId('param-addon-field-endBDirection').selectOption('left');
    await page.getByTestId('param-addon-field-endBAngleDeg').fill('90');
    await page.getByTestId('param-addon-field-endARadius').fill('16');
    await page.getByTestId('param-addon-field-endBRadius').fill('9');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(page.getByTestId('hook-ghost-callout-overlay')).toHaveCount(0);
    await saveHookShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates Parametric Hook crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, hooksEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-hook').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('hook-show-callouts')).toBeChecked();
    await expect(page.getByTestId('hook-ghost-callout-overlay')).toBeVisible();
    await page.getByTestId('param-addon-preset-c-hook').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('C-style');
    await page.getByTestId('param-addon-field-endBAngleDeg').fill('90');
    await expect(page.getByTestId('param-addon-summary')).toContainText('twisted');

    await page.getByTestId('param-addon-preset-square-shelf-s').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Square');
    await expect(page.getByTestId('param-addon-field-endAInnerSize')).toBeVisible();
    await page.getByTestId('param-addon-preset-rect-frame-c').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Rect');
    await expect(page.getByTestId('param-addon-field-endAInnerWidth')).toBeVisible();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    const toggleRow = page.getByTestId('hook-show-callouts-row');
    await expect(toggleRow).toBeVisible();
    const toggleBox = await toggleRow.boundingBox();
    if (toggleBox) expect(toggleBox.height).toBeGreaterThanOrEqual(44);

    // Inner-screen callout badges stay strictly right of fold x=376 with zero overlap
    const badgeBoxes = await page.locator('[data-testid^="hook-callout-"]').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }),
    );
    expect(badgeBoxes.length).toBeGreaterThan(0);
    for (const b of badgeBoxes) {
      expect(b.left).toBeGreaterThanOrEqual(376);
    }
    for (let i = 0; i < badgeBoxes.length; i += 1) {
      for (let j = i + 1; j < badgeBoxes.length; j += 1) {
        const a = badgeBoxes[i];
        const b = badgeBoxes[j];
        if (!a || !b) continue;
        const overlaps =
          a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        expect(overlaps).toBe(false);
      }
    }

    await page.getByTestId('param-help-endAOpening').click();
    const popBox = await page.getByTestId('opt-help-popover').boundingBox();
    expect(popBox).not.toBeNull();
    if (popBox) {
      expect(popBox.y).toBeGreaterThanOrEqual(0);
      expect(popBox.x + popBox.width).toBeLessThanOrEqual(376);
    }
    await saveHookShot(page, 'app-param-hooks-callouts-tooltips-04-inner-screen.png');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(page.getByTestId('hook-ghost-callout-overlay')).toHaveCount(0);
    await saveHookShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
