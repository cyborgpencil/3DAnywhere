import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

/** Stable right-rail order. A missing id fails the journey in that mode. */
const GLOBAL_RIGHT_RAIL_IDS = [
  'rail-select',
  'rail-spline',
  'rail-move',
  'rail-rotate',
  'rail-scale',
  'rail-array',
  'rail-align',
  'rail-measure',
  'rail-snap',
  'rail-show',
  'rail-units-toggle',
  'rail-undo',
  'rail-redo',
] as const;

const MODE_IDS = ['sketch', 'part', 'materials', 'mesh', 'svg', 'scan', 'cam', 'motion'] as const;

async function press(page: Page, testInfo: TestInfo, testId: string): Promise<void> {
  const target = page.getByTestId(testId);
  if (testInfo.project.name === 'inner-screen-touch') {
    await target.tap();
    return;
  }
  await target.click();
}

async function railIds(page: Page): Promise<string[]> {
  return page
    .locator('nav.rail--right button')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''));
}

async function disabledReason(page: Page, testId: string): Promise<string | null> {
  const button = page.getByTestId(testId);
  const own = await button.getAttribute('data-tooltip');
  if (own) return own;
  return button.locator('xpath=..').getAttribute('data-tooltip');
}

async function expectGlobalRail(page: Page, mode: string): Promise<void> {
  const rail = page.locator('nav.rail--right');
  await expect(rail, mode).toBeVisible();
  expect(await railIds(page), mode).toEqual([...GLOBAL_RIGHT_RAIL_IDS]);
  await expect(page.getByTestId('bottom-tabs').getByTestId('rail-settings'), mode).toBeVisible();
}

async function selectMode(page: Page, testInfo: TestInfo, mode: string): Promise<void> {
  await press(page, testInfo, 'mode-dropdown');
  await press(page, testInfo, `mode-${mode}`);
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', mode);
}

test.describe('global right rail', () => {
  test('keeps every right-rail button in every mode, including 3D Sketch', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse' && testInfo.project.name !== 'inner-screen-touch',
      'Desktop and inner-screen coverage.',
    );
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    await expectGlobalRail(page, 'sketch');
    await expect(page.getByTestId('rail-spline')).toBeEnabled();
    await expect(page.getByTestId('rail-align')).toBeEnabled();
    expect(await disabledReason(page, 'rail-align')).toBe('Align sketch geometry to an edge');

    for (const mode of MODE_IDS) {
      if (mode === 'sketch') continue;
      await selectMode(page, testInfo, mode);
      await expectGlobalRail(page, mode);
    }

    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'motion');
    await expect(page.getByTestId('rail-spline')).toBeDisabled();
    expect(await disabledReason(page, 'rail-spline')).toBe('Spline: Sketch mode only');
    await expect(page.getByTestId('rail-array')).toBeDisabled();
    expect(await disabledReason(page, 'rail-array')).toBe('Array: Sketch or Part only');

    await selectMode(page, testInfo, 'part');
    await expect(page.getByTestId('rail-spline')).toBeDisabled();
    expect(await disabledReason(page, 'rail-spline')).toBe('Spline: Sketch mode only');
    await expect(page.getByTestId('rail-align')).toBeDisabled();
    expect(await disabledReason(page, 'rail-align')).toBe('Align: create at least 2 bodies first');
    await expect(page.getByTestId('rail-array')).toBeEnabled();

    await press(page, testInfo, 'rail-part-sketch');
    await press(page, testInfo, 'part-sketch-3d');
    await expect(page.getByTestId('sketch-3d-strip')).toBeVisible();
    await expect(page.getByTestId('mode-dropdown')).toContainText('Sketch');
    // Face-on Sketch reports data-mode "sketch"; a 3D Sketch reports the camera view "3d-view".
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', '3d-view');
    await expectGlobalRail(page, '3d-sketch');
    await expect(page.getByTestId('rail-spline')).toBeEnabled();
    await expect(page.getByTestId('rail-align')).toBeEnabled();
    expect(await disabledReason(page, 'rail-align')).toBe('Align sketch geometry to an edge');

    if (testInfo.project.name === 'inner-screen-touch') {
      const railBox = await page.locator('nav.rail--right').boundingBox();
      if (!railBox) throw new Error('Missing right rail box');
      expect(railBox.x).toBeGreaterThanOrEqual(384);
      for (const id of GLOBAL_RIGHT_RAIL_IDS) {
        const box = await page.getByTestId(id).boundingBox();
        if (!box) throw new Error(`Missing box for ${id}`);
        expect(box.height, id).toBeGreaterThanOrEqual(44);
        expect(box.width, id).toBeGreaterThanOrEqual(44);
        expect(box.x, id).toBeGreaterThanOrEqual(384);
      }
      const settingsBox = await page
        .getByTestId('bottom-tabs')
        .getByTestId('rail-settings')
        .boundingBox();
      if (!settingsBox) throw new Error('Missing box for bottom-rail rail-settings');
      expect(settingsBox.height, 'rail-settings').toBeGreaterThanOrEqual(44);
      expect(settingsBox.width, 'rail-settings').toBeGreaterThanOrEqual(44);
      expect(settingsBox.x, 'rail-settings').toBeGreaterThanOrEqual(384);
    }
  });
});
