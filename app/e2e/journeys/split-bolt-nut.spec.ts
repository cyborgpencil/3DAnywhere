import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.SPLIT_BOLT_NUT_SHOT_DIR ?? '';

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

test.use({ actionTimeout: 15_000 });

test.describe('Split Bolt and Nut top selections journey', () => {
  test('desktop: lists Bolt and Nut first, separates params, syncs mm/in & Outliner, and generates real OCCT bodies', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Legacy Nut clearance field path: paramThreadsPlus default-ON since Q-269, so opt out here.
    await gotoApp(page, '/?3da-test=1&flag-paramThreadsPlus=0');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();

    // Part › More exposes separate Bolt… and Nut… items instead of combined Nuts and Bolts…
    await page.getByTestId('rail-part-more').click();
    await expect(page.getByTestId('part-more-bolt')).toContainText('Bolt');
    await expect(page.getByTestId('part-more-nut')).toContainText('Nut');
    await expect(page.getByTestId('part-more-bolt-tool')).toHaveCount(0);

    // Parametric Objects Library puts Bolt first and Nut second at the very top
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    const cardIds = await page
      .locator('[data-testid^="param-addon-card-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    expect(cardIds.slice(0, 3)).toEqual([
      'param-addon-card-bolt',
      'param-addon-card-nut',
      'param-addon-card-case-with-inserts',
    ]);
    await expect(page.getByTestId('param-addon-card-bolt-tool')).toHaveCount(0);
    await saveShot(page, 'app-01-desktop-library-top.png');

    // Configure Bolt: bolt-only fields only, real-time mm/in toggle, generate 1 solid
    await page.getByTestId('param-addon-def-bolt').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-field-headStyle')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-lengthMode')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-partMode')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-nutStyle')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-summary')).toContainText('1 body (Bolt)');

    const railToggle = page.getByTestId('rail-units-toggle');
    await railToggle.click();
    await expect(railToggle).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('param-addon-summary')).toContainText('0.236 in');
    await railToggle.click();
    await expect(railToggle).toHaveAttribute('data-unit', 'mm');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Major Ø 6 mm');

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expectOkShapes(harness, 1);

    const docAfterBolt = await harness.readDocument();
    const boltInst = docAfterBolt.parametricObjects?.[0];
    expect(boltInst?.definitionId).toBe('bolt');
    await page.getByTestId('rail-pull-right').click();
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    if (boltInst) {
      const boltRow = page.getByTestId(`outliner-row-param:${boltInst.id}`);
      await expect(boltRow).toBeVisible();
      await page.getByTestId(`outliner-name-param:${boltInst.id}`).click();
      await expect(boltRow).toHaveAttribute('data-selected', 'true');
    }
    await saveShot(page, 'app-02-desktop-bolt.png');

    // Open Nut via Part › More › Nut… -> nut-only fields, real-time mm/in update, generate 2nd solid
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-nut').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-nutStyle')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-nutClearanceMm')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-partMode')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-headStyle')).toHaveCount(0);
    await expect(page.getByTestId('param-addon-field-lengthMode')).toHaveCount(0);

    await railToggle.click();
    await expect(railToggle).toHaveAttribute('data-unit', 'in');
    await expect(page.getByTestId('param-addon-field-nutClearanceMm')).toHaveValue('0.008');
    await expect(page.getByTestId('param-addon-summary')).toContainText('0.244 in');
    await railToggle.click();
    await expect(railToggle).toHaveAttribute('data-unit', 'mm');
    await expect(page.getByTestId('param-addon-field-nutClearanceMm')).toHaveValue('0.2');

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expectOkShapes(harness, 2);

    const docAfterNut = await harness.readDocument();
    const nutInst = docAfterNut.parametricObjects?.[1];
    expect(nutInst?.definitionId).toBe('nut');
    if (!(await page.getByTestId('outliner-panel').isVisible())) {
      await page.getByTestId('rail-pull-right').click();
    }
    await expect(page.getByTestId('outliner-panel')).toBeVisible();
    if (nutInst) {
      const nutRow = page.getByTestId(`outliner-row-param:${nutInst.id}`);
      await expect(nutRow).toBeVisible();
      await page.getByTestId(`outliner-name-param:${nutInst.id}`).click();
      await expect(nutRow).toHaveAttribute('data-selected', 'true');
    }
    await saveShot(page, 'app-03-desktop-nut.png');

    expect(errors).toEqual([]);
  });

  test('inner-screen: keeps split Bolt/Nut top selections crease-safe with >= 44px touch targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);

    const cardIds = await page
      .locator('[data-testid^="param-addon-card-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')));
    expect(cardIds.slice(0, 2)).toEqual(['param-addon-card-bolt', 'param-addon-card-nut']);

    const boltBtnBox = await page.getByTestId('param-addon-def-bolt').boundingBox();
    const nutBtnBox = await page.getByTestId('param-addon-def-nut').boundingBox();
    const cfgBtnBox = await page.getByTestId('param-addon-configure').boundingBox();
    expect(boltBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(nutBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(cfgBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await saveShot(page, 'app-04-inner-library.png');

    await page.getByTestId('param-addon-def-nut').click();
    await page.getByTestId('param-addon-configure').click();
    const nutFormBox = await panel.boundingBox();
    expect(nutFormBox).not.toBeNull();
    if (nutFormBox) expect(nutFormBox.x + nutFormBox.width).toBeLessThanOrEqual(376);
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    expect(genBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    expect(errors).toEqual([]);
  });
});
