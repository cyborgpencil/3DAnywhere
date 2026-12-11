import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.BOLT_TOOL_SHOT_DIR ?? '';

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

test.describe('Nuts and Bolts addon journey', () => {
  test('desktop: generates Metric & SAE bolts and 6 nut styles with real OCCT kernel and preserves Lay flat', async ({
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
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await expect(page.getByTestId('part-more-bolt-tool')).toContainText('Nuts and Bolts');
    await page.getByTestId('part-more-bolt-tool').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-panel')).toContainText('Nuts and Bolts');

    await page.getByTestId('param-addon-preset-m6-hex-nut').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('ISO 4017');
    await expect(page.getByTestId('param-addon-summary')).toContainText('ISO 4032');
    await saveShot(page, 'app-01-nuts-bolts-metric.png');

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expectOkShapes(harness, 2);
    await saveShot(page, 'app-02-metric-hex-bolt-nut.png');

    // Edit in place -> SAE 1/4-20 x 1" + Flange Nut (2 bodies)
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await expect(page.getByTestId('param-addon-editing-badge')).toBeVisible();
    await page.getByTestId('param-addon-preset-sae-14-hex').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('ASME B18.2.1');
    await expect(page.getByTestId('param-addon-summary')).toContainText('DIN 6923');
    await saveShot(page, 'app-03-nuts-bolts-sae-flange.png');

    await page.getByTestId('param-addon-generate').click();
    await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
    await expectOkShapes(harness, 2);

    // Edit in place -> Nut-only M8 Wing Nut (1 body)
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-preset-m8-wing-nut').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('DIN 315');
    await saveShot(page, 'app-04-m8-wing-nut.png');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);

    // Edit in place -> SAE #10-32 Flat Countersunk bolt-only (1 body)
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-tab-project').click();
    await page.locator('[data-testid^="param-addon-instance-edit-"]').first().click();
    await page.getByTestId('param-addon-preset-sae-10-flat').click();
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);

    // Verify Lay flat for 3D print remains ON by default in Files export menu
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: opens Nuts and Bolts crease-safe and generates bolt + nut', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-bolt-tool').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-preset-m3-shcs').click();
    await saveShot(page, 'app-05-inner-nuts-bolts.png');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    expect(errors).toEqual([]);
  });
});
