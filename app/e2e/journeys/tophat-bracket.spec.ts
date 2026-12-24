import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.TOPHAT_BRACKET_SHOT_DIR ?? '';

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
      { timeout: 120_000 },
    )
    .toBe(count);
}

async function openTophatConfigure(page: Page): Promise<HarnessClient> {
  await gotoApp(page, resolveAppEntryPath());
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-card-tophat-bracket')).toHaveCount(1);
  await page.getByTestId('param-addon-def-tophat-bracket').click();
  await page.getByTestId('param-addon-configure').click();
  return harness;
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Tophat Bracket', () => {
  test('desktop: independent flange / hub / bore sections, 5 presets, type-specific fields, builds watertight solid', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const harness = await openTophatConfigure(page);
    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    for (const id of [
      'tophat-npt-1-1-2',
      'tophat-npt-3-4',
      'tophat-npt-1-2',
      'tophat-mini-1in',
      'tophat-x1c-max',
    ]) {
      await expect(page.getByTestId(`param-addon-preset-${id}`)).toHaveCount(1);
    }

    // Q-330: hole inputs are enabled for every non-None type and disabled only for None.
    const zKeys = ['bottomHoleCount', 'bottomHoleDia', 'bottomBoltCircle', 'bottomHoleStartAngle'];
    const sideKeys = ['topSideHoleCount', 'topSideHoleHeight', 'topSideHoleStartAngle'];
    const fieldOf = (key: string) => page.getByTestId(`param-addon-field-${key}`).first();
    for (const type of ['countersunk', 'through', 'counterbore', 'slotted', 'keyhole']) {
      await page.getByTestId('param-addon-field-bottomHoleType').selectOption(type);
      for (const key of zKeys) await expect(fieldOf(key), `${key} @ ${type}`).toBeEnabled();
    }
    await page.getByTestId('param-addon-field-bottomHoleType').selectOption('none');
    for (const key of zKeys) await expect(fieldOf(key)).toBeDisabled();
    await page.getByTestId('param-addon-field-bottomHoleType').selectOption('through');
    for (const key of zKeys) await expect(fieldOf(key)).toBeEnabled();
    await fieldOf('bottomHoleCount').fill('3');
    await expect(fieldOf('bottomHoleCount')).toHaveValue('3');
    for (const type of ['through', 'countersunk', 'counterbore', 'threaded', 'slotted']) {
      await page.getByTestId('param-addon-field-topSideHoleType').selectOption(type);
      for (const key of sideKeys) await expect(fieldOf(key), `${key} @ ${type}`).toBeEnabled();
    }
    await page.getByTestId('param-addon-field-topSideHoleType').selectOption('none');
    for (const key of sideKeys) await expect(fieldOf(key)).toBeDisabled();
    await page.getByTestId('param-addon-field-topSideHoleType').selectOption('through');
    await page.getByTestId('param-addon-field-bottomHoleType').selectOption('countersunk');

    // Type-specific fields follow the selected hole type.
    await expect(page.getByTestId('param-addon-field-bottomCskDia')).toHaveCount(1);
    await expect(page.getByTestId('param-addon-field-bottomCboreDia')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-topSideThread')).toHaveCount(0);
    await page.getByTestId('param-addon-field-bottomHoleType').selectOption('counterbore');
    await expect(page.getByTestId('param-addon-field-bottomCboreDia')).toHaveCount(1);
    await expect(page.getByTestId('param-addon-field-bottomCskDia')).toHaveCount(0);
    await page.getByTestId('param-addon-field-topSideHoleType').selectOption('threaded');
    await expect(page.getByTestId('param-addon-field-topSideThread')).toHaveCount(1);
    await page.getByTestId('param-addon-field-boreThreadStandard').selectOption('metric');
    await expect(page.getByTestId('param-addon-field-boreMetricSize')).toHaveCount(1);
    await expect(page.getByTestId('param-addon-field-boreNptSize')).toHaveCount(0);

    // Presets reset everything and update the summary.
    const fpBefore = await panel.getAttribute('data-ghost-fingerprint');
    await page.getByTestId('param-addon-preset-tophat-mini-1in').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('25.4');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpBefore);
    const fpMini = await panel.getAttribute('data-ghost-fingerprint');
    await page.getByTestId('param-addon-preset-tophat-npt-1-1-2').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('114.3');
    await expect(page.getByTestId('param-addon-summary')).toContainText('1-1/2 in NPT');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpMini);

    await saveShot(page, 'app-tophat-bracket-desktop-panel.png');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(panel).toBeHidden();
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    await saveShot(page, 'app-tophat-bracket-desktop.png');
    expect(errors).toEqual([]);
  });

  test('desktop: plain warnings clear live and the focused field draws a yellow highlight that follows zoom', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(300_000);
    await openTophatConfigure(page);
    const panel = page.getByTestId('param-addon-panel');
    await expect(panel.locator('.paddon-section-title')).toHaveText([
      'Bottom',
      'Bottom holes',
      'Top',
      'Side holes',
      'Inside bore',
    ]);

    // Plain-language warning appears while typing and clears without Update & Regenerate.
    const dia = page.getByTestId('param-addon-field-bottomDiameter');
    await dia.fill('80');
    await expect(page.getByTestId('param-addon-validation-error')).toContainText(
      'Bottom holes do not fit - make the base wider or the holes smaller.',
    );
    await expect(page.getByTestId('param-addon-generate')).toBeDisabled();
    await dia.fill('114.3');
    await expect(page.getByTestId('param-addon-validation-error')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-generate')).toBeEnabled();
    const height = page.getByTestId('param-addon-field-topSideHoleHeight');
    await height.fill('17');
    await expect(page.getByTestId('param-addon-validation-error')).toContainText(
      'Side holes stick out of the top - make the top taller or the side holes smaller.',
    );
    await height.fill('9');
    await expect(page.getByTestId('param-addon-validation-error')).toHaveCount(0);

    // Yellow highlight follows the focused field and the camera (wheel zoom at the pointer).
    await height.blur();
    await page.mouse.move(700, 24);
    await expect(page.getByTestId('tophat-ghost-overlay')).toHaveCount(0);
    await page.getByTestId('param-addon-field-bottomHoleDia').focus();
    const hl = page.getByTestId('tophat-highlight');
    await expect(hl).toHaveAttribute('data-region', 'bottomHoles');
    await expect(hl).toHaveAttribute('fill', '#facc15');
    await expect(hl).toHaveAttribute('opacity', '0.4');
    await expect(page.getByTestId('tophat-active-callout')).toContainText('Editing: Bottom holes');
    const firstShape = page.getByTestId('tophat-highlight-shape').first();
    const before = await firstShape.getAttribute('points');
    const box = await page.getByTestId('world-view-canvas').boundingBox();
    if (!box) throw new Error('Missing world-view-canvas bounding box');
    // The focused field keeps its highlight while the pointer leaves it for the canvas.
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5);
    await expect(hl).toHaveAttribute('data-region', 'bottomHoles');
    await page.mouse.wheel(0, -400);
    await expect
      .poll(async () => page.getByTestId('tophat-highlight-shape').first().getAttribute('points'))
      .not.toBe(before);
    await page.getByTestId('param-addon-field-topHeight').focus();
    await expect(page.getByTestId('tophat-highlight')).toHaveAttribute('data-region', 'hub');
    await saveShot(page, 'app-tophat-bracket-highlight.png');
  });

  test('inner-screen: crease-safe panel <= 376 px with >= 44 px touch targets builds watertight solid', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const harness = await openTophatConfigure(page);
    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    expect(genBox).not.toBeNull();
    if (genBox) expect(genBox.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByTestId('param-addon-summary')).toContainText('114.3');
    await saveShot(page, 'app-tophat-bracket-inner-panel.png');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(panel).toBeHidden();
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    await saveShot(page, 'app-tophat-bracket-inner.png');
    expect(errors).toEqual([]);
  });
});
