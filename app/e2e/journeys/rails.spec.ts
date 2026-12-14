import { expect, test, type Page } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';

async function hoverTooltip(page: Page, testId: string): Promise<string> {
  const target = page.getByTestId(testId);
  const box = await target.boundingBox();
  if (!box) throw new Error(`Missing bounding box for ${testId}`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(450);
  const tip = (await page.getByTestId('desktop-tooltip').textContent()) ?? '';
  await page.mouse.move(400, 400);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('desktop-tooltip')).toHaveCount(0);
  return tip;
}

test.describe('rails audit, flyout, and Select-pressed contract (C)', () => {
  test('walks Sketch and Part rails, tooltips, Modify flyout, and Select contract on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse rail audit.');
    test.setTimeout(180_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, testInfo);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      // Sketch left rail order (Shapes flyout appears once Polygon exists), Select pressed when idle.
      await expect(page.getByTestId('rail-shapes')).toHaveCount(1);
      const sketchLeftIds = await page
        .locator('nav.rail--left [data-testid^="rail-"]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
      expect(sketchLeftIds).toEqual([
        'rail-new-sketch',
        'rail-tool-sketch.node',
        'rail-tool-sketch.line',
        'rail-tool-sketch.arc',
        'rail-tool-sketch.circle',
        'rail-tool-sketch.rect',
        'rail-tool-dimensions.dimension',
        'rail-tool-3d-view.constrain',
        'rail-construct',
        'rail-show-constraints',
        'rail-project',
        'rail-shapes',
        'rail-modify',
        'rail-features',
      ]);

      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await page.getByTestId('rail-tool-sketch.rect').click();
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');

      // Project panel in Sketch turns Select off while open.
      await page.getByTestId('rail-project').click();
      await expect(page.getByTestId('project-panel')).toBeVisible();
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');

      // Measure tool in Sketch turns Select off while armed.
      await page.getByTestId('rail-measure').click();
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');

      // Focus ring visible on rail controls, tooltips show shortcut & disabled reason.
      await page.getByTestId('rail-select').focus();
      const focusOutline = await page
        .getByTestId('rail-select')
        .evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(focusOutline).not.toBe('none');
      expect(await hoverTooltip(page, 'rail-tool-sketch.rect')).toContain('RectangleR');
      expect(await hoverTooltip(page, 'rail-spline')).toContain('SplineS');
      expect(await hoverTooltip(page, 'rail-measure')).toContain('MeasureM');

      // Modify flyout keyboard navigation (ArrowDown opens, ArrowDown moves, Esc closes back to trigger).
      const modifyBtn = page.getByTestId('rail-modify');
      await modifyBtn.focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('modify-flyout')).toBeVisible();
      await expect(modifyBtn).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByTestId('modify-offset')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('modify-trim')).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('modify-mirror')).toBeFocused();
      await expect(page.getByTestId('modify-hatch')).toHaveCount(0);
      await page.keyboard.press('ArrowDown');
      await expect(page.getByTestId('modify-offset')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('modify-flyout')).toHaveCount(0);
      await expect(modifyBtn).toBeFocused();

      // Draw a closed profile so Extrude/Revolve become enabled when switching to Part.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: -60, dy: 40 });
      await driver.tap({ dx: 60, dy: -40 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-select').click();

      await page.getByTestId('mode-dropdown').click();
      await expect(page.getByTestId('mode-menu')).not.toContainText('Coming soon');
      await expect(page.getByTestId('mode-mesh')).toBeVisible();
      await page.getByTestId('mode-part').click();
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await expect(page.getByTestId('rail-part-extrude')).toBeEnabled({ timeout: 60_000 });

      const partLeftIds = await page
        .locator('nav.rail--left [data-testid^="rail-"]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
      expect(partLeftIds).toEqual([
        'rail-part-extrude',
        'rail-part-revolve',
        'rail-part-fillet',
        'rail-part-chamfer',
        'rail-part-hole',
        'rail-part-boolean',
        'rail-part-bridge',
        'rail-part-split',
        'rail-part-shell',
        'rail-part-pattern',
        'rail-part-sketch',
        'rail-part-more',
        'rail-features',
      ]);

      // Enabled vs disabled tooltips before any solid exists.
      expect(await hoverTooltip(page, 'rail-part-extrude')).toContain('ExtrudeE');
      expect(await hoverTooltip(page, 'rail-part-revolve')).toBe('Revolve');
      expect(await hoverTooltip(page, 'rail-part-fillet')).toBe('Fillet: create a solid first');
      expect(await hoverTooltip(page, 'rail-part-boolean')).toBe('Boolean: needs two bodies');
      expect(await hoverTooltip(page, 'rail-part-split')).toBe('Split body: needs a body');
      expect(await hoverTooltip(page, 'rail-part-shell')).toBe('Create a solid body first');
      expect(await hoverTooltip(page, 'rail-part-pattern')).toBe('Linear pattern: needs a body');

      // Extrude body -> check Fillet, Chamfer, Hole, Split tooltips and Select-pressed contract.
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'false');
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');

      expect(await hoverTooltip(page, 'rail-part-fillet')).toContain('FilletShift+F');
      expect(await hoverTooltip(page, 'rail-part-chamfer')).toContain('ChamferShift+C');
      expect(await hoverTooltip(page, 'rail-part-hole')).toBe('Hole');
      expect(await hoverTooltip(page, 'rail-part-split')).toContain('Split bodyX');
      expect(await hoverTooltip(page, 'rail-part-pattern')).toBe('Linear pattern');
    } finally {
      await driver.dispose();
    }
  });

  test('provides 44 px flyout touch targets and outside-tap close on inner-screen-touch', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch rail check.');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');

      await page.getByTestId('rail-modify').click();
      const menu = page.getByTestId('modify-flyout');
      await expect(menu).toBeVisible();
      const firstBox = await page.getByTestId('modify-offset').boundingBox();
      expect(firstBox?.height ?? 0).toBeGreaterThanOrEqual(44);

      // Tap outside closes the flyout.
      await page.mouse.click(400, 400);
      await expect(menu).toHaveCount(0);
    } finally {
      // Nothing to dispose.
    }
  });
});
