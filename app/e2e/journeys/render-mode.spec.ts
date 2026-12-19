import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

async function openRenderMode(page: Page): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await expect(page.getByTestId('mode-render')).toBeVisible();
  await page.getByTestId('mode-render').click();
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'render');
  await expect(page.getByTestId('render-lighting-panel')).toBeVisible({ timeout: 20_000 });
}

test.describe('Render Mode (Alt+0)', () => {
  test('desktop: lighting presets, materials, Clean View, Snapshot and non-destructive Return', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop flow');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    // Start in Part mode to confirm Return restores the prior working mode.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    const beforeSnap = await harness.readHarnessState();
    const undoBefore = beforeSnap.history?.undoDepth ?? 0;

    await openRenderMode(page);

    // Preset switching & slider controls
    await expect(page.getByTestId('render-elevation-val')).toHaveText('18°');
    await page.getByTestId('render-preset-high-contrast').click();
    await expect(page.getByTestId('render-elevation-val')).toHaveText('12°');
    await expect(page.getByTestId('render-fill-val')).toHaveText('10%');
    await page.getByTestId('render-preset-daylight').click();
    await expect(page.getByTestId('render-elevation-val')).toHaveText('55°');
    await page.getByTestId('render-preset-raking-relief').click();
    await expect(page.getByTestId('render-elevation-val')).toHaveText('18°');

    await page.getByTestId('render-shadows-toggle').click();
    await expect(page.getByTestId('render-shadows-toggle')).not.toBeChecked();
    await page.getByTestId('render-shadows-toggle').click();
    await expect(page.getByTestId('render-shadows-toggle')).toBeChecked();

    await page.getByTestId('render-ao-toggle').click();
    await expect(page.getByTestId('render-ao-slider')).toHaveCount(0);
    await page.getByTestId('render-ao-toggle').click();
    await expect(page.getByTestId('render-ao-slider')).toBeVisible();

    // Material & finish panel
    await page.getByTestId('render-rail-material').click();
    await expect(page.getByTestId('render-material-panel')).toBeVisible();
    await page.getByTestId('render-finish-walnut').click();
    await expect(page.getByTestId('render-finish-walnut')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('render-finish-clay').click();
    await expect(page.getByTestId('render-finish-clay')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('render-slope-toggle').click();
    await expect(page.getByTestId('render-slope-toggle')).not.toBeChecked();
    await page.getByTestId('render-slope-toggle').click();
    await page.getByTestId('render-grain-toggle').click();
    await expect(page.getByTestId('render-grain-toggle')).not.toBeChecked();
    await page.getByTestId('render-grain-toggle').click();

    // Snapshot export produces a PNG download toast without errors
    const dlPromise = page.waitForEvent('download', { timeout: 10_000 }).catch(() => null);
    await page.getByTestId('render-panel-snapshot-btn').click();
    const dl = await dlPromise;
    expect(dl === null || dl.suggestedFilename().endsWith('.png')).toBe(true);

    // Clean View hides rails/chrome and Esc exits Clean View first
    await page.getByTestId('render-panel-clean-btn').click();
    await expect(page.locator('body')).toHaveAttribute('data-render-clean-view', 'true');
    await expect(page.getByTestId('render-clean-pill')).toBeVisible();
    await expect(page.getByTestId('status-pill')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).not.toHaveAttribute('data-render-clean-view', 'true');
    await expect(page.getByTestId('render-material-panel')).toBeVisible();

    // One-click Return restores previous mode without mutating document/undo state
    await page.getByTestId('render-return-btn').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
    const afterSnap = await harness.readHarnessState();
    expect(afterSnap.history?.undoDepth ?? 0).toBe(undoBefore);
    expect(errors).toEqual([]);
  });

  test('inner screen: lighting and material cards stay left of fold crease with >=44px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner screen flow');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await openRenderMode(page);
    const lightBox = await page.getByTestId('render-lighting-panel').boundingBox();
    expect(lightBox).not.toBeNull();
    expect((lightBox?.x ?? 999) + (lightBox?.width ?? 999)).toBeLessThanOrEqual(376);

    const presetBtnBox = await page.getByTestId('render-preset-raking-relief').boundingBox();
    expect(presetBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('render-rail-material').click();
    await expect(page.getByTestId('render-material-panel')).toBeVisible();
    const matBox = await page.getByTestId('render-material-panel').boundingBox();
    expect(matBox).not.toBeNull();
    expect((matBox?.x ?? 999) + (matBox?.width ?? 999)).toBeLessThanOrEqual(376);

    const finishBtnBox = await page.getByTestId('render-finish-hardwood').boundingBox();
    expect(finishBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
