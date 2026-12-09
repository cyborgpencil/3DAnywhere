import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';

async function drawRect(
  page: Page,
  driver: InputDriver,
  a: { dx: number; dy: number },
  b: { dx: number; dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(a);
  await driver.tap(b);
  await page.getByTestId('tool-popup-apply').click();
  await expect(page.getByTestId('tool-popup')).toHaveCount(0);
}

test.describe('CH-REWRITE-SPB3: Items 11, 13, and 16', () => {
  test('Item 11: Part selects visible sketches, Extrude pre-fills, and OK auto-hides only the consumed sketch (spb2-12)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await drawRect(page, driver, { dx: -90, dy: -60 }, { dx: 90, dy: 60 });
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy').click();
    await drawRect(page, driver, { dx: 120, dy: -40 }, { dx: 180, dy: 40 });

    const beforeDoc = await harness.readDocument();
    const sketchIds = Object.values(beforeDoc.nodes)
      .filter((n) => n.kind === 'sketch')
      .map((n) => n.id);
    expect(sketchIds.length).toBe(2);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();

    const [firstSketchId, secondSketchId] = sketchIds;
    if (!firstSketchId || !secondSketchId) throw new Error('Expected 2 sketches');
    await page.getByTestId(`outliner-name-${firstSketchId}`).click();
    const midDoc = await harness.readDocument();
    expect(midDoc.activeSketchId).toBeNull();

    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-panel')).toBeVisible();
    await expect(page.getByTestId('extrude-sketch-select')).toHaveValue(firstSketchId);
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    const afterDoc = await harness.readDocument();
    expect(afterDoc.nodes[firstSketchId]?.visible).toBe(false);
    expect(afterDoc.nodes[secondSketchId]?.visible).toBe(true);
  });

  test('Item 13: Settings > Navigation shows only Default and Blender presets with mouse + touch rows (spb2-13)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    await page.getByTestId('rail-settings').click();
    await expect(page.getByTestId('settings-navigation')).toBeVisible();
    await page.getByTestId('settings-navigation').click();
    const panel = page.getByTestId('navigation-presets-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('nav-preset-default')).toBeVisible();
    await expect(page.getByTestId('nav-preset-blender')).toBeVisible();
    await expect(page.getByTestId('nav-preset-mobile')).toHaveCount(0);
    await expect(panel).toContainText('MOUSE & KEYBOARD');
    await expect(panel).toContainText('TOUCH (INNER SCREEN)');

    await page.getByTestId('nav-preset-blender').click();
    await expect(page.getByTestId('nav-preset-blender')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('nav-emulate-3btn').click();
    await expect(page.getByTestId('nav-emulate-3btn')).toBeChecked();
    await page.getByTestId('nav-presets-close').click();
    await expect(panel).toHaveCount(0);
    await expect(page.getByTestId('settings-navigation')).toContainText('Blender');
  });

  test('Item 16: Materials mode (Alt+8, Mat. trigger) assigns preset to body, shows Outliner dot, and undoes in one step (spb2-14)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await drawRect(page, driver, { dx: -80, dy: -60 }, { dx: 80, dy: 60 });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-extrude').click();
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

    await page.getByTestId('mode-dropdown').click();
    await expect(page.getByTestId('mode-materials')).toContainText('Materials');
    await expect(page.getByTestId('mode-materials')).toContainText('Alt+8');
    await page.getByTestId('mode-materials').click();

    await expect(page.getByTestId('mode-dropdown')).toContainText('Mat.');
    await expect(page.getByTestId('materials-panel')).toBeVisible();
    await page.getByTestId('mat-preset-pla-teal').click();

    const styledDoc = await harness.readDocument();
    const styledEntries = Object.entries(styledDoc.bodyStyles ?? {});
    expect(styledEntries.length).toBe(1);
    expect(styledEntries[0]?.[1]?.colorHex).toBe('#2EC4C6');

    await page.getByTestId('rail-pull-right').click();
    const bodyNode = Object.values(styledDoc.nodes).find((n) => n.kind === 'body');
    if (!bodyNode) throw new Error('Expected body node');
    await expect(page.getByTestId(`outliner-swatch-${bodyNode.id}`)).toBeVisible();

    await page.keyboard.press('Control+z');
    const undoneDoc = await harness.readDocument();
    expect(undoneDoc.bodyStyles).toBeUndefined();
  });
});
