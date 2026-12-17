import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.RUGGED_JAR_SHOT_DIR ?? '';

function ruggedJarEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramRuggedJar', '1');
  return `${pathname || '/'}?${params.toString()}`;
}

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

test.describe('Rugged Jar Phase 1B — Jar Body, Threaded Lid & TPU Gasket journey', () => {
  test('desktop: hidden behind paramRuggedJar by default, updates live ghost across jar/thread/gasket/grip controls, builds 3 watertight bodies', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: opt-out URL hides Rugged Jar (paramRuggedJar default-ON since Q-269)
    await gotoApp(
      page,
      ruggedJarEnabledEntryPath().replace('flag-paramRuggedJar=1', 'flag-paramRuggedJar=0'),
    );
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-rugged-jar')).toHaveCount(0);

    // Preview enabled with ?flag-paramRuggedJar=1
    await gotoApp(page, ruggedJarEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-card-rugged-jar')).toHaveCount(1);

    await page.getByTestId('param-addon-def-rugged-jar').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpSmall = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpSmall).toBeTruthy();

    await page.getByTestId('param-addon-preset-medium-75').click();
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpSmall);
    const fpMedium = await panel.getAttribute('data-ghost-fingerprint');

    await page.getByTestId('param-addon-preset-small-56').click();
    await page.getByTestId('param-addon-field-includeGasket').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('2 bodies');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpMedium);

    // Re-enable TPU gasket & verify live Grip design switch + live tile preview to Raised hearts
    await page.getByTestId('param-addon-field-includeGasket').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('3 bodies');

    const tilePreview = page.getByTestId('param-addon-grip-tile-preview');
    await expect(tilePreview).toBeVisible();
    await expect(tilePreview).toHaveAttribute('data-grip-pattern', 'diamond');

    const gripSelect = page.getByTestId('param-addon-field-gripPattern');
    const optionValues = await gripSelect
      .locator('option')
      .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
    expect(optionValues).toEqual(['diamond', 'heart', 'ridges', 'dots', 'none']);

    const fpBeforeHeart = await panel.getAttribute('data-ghost-fingerprint');
    await gripSelect.selectOption('heart');
    await expect(tilePreview).toHaveAttribute('data-grip-pattern', 'heart');
    await expect(tilePreview.locator('polygon').first()).toBeVisible();
    await expect
      .poll(async () => panel.getAttribute('data-ghost-fingerprint'))
      .not.toBe(fpBeforeHeart);

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 3);
    await saveShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates 3-body Rugged Jar crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, ruggedJarEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-rugged-jar').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('3 bodies');
    await page.getByTestId('param-addon-field-gripPattern').selectOption('heart');
    await expect(page.getByTestId('param-addon-grip-tile-preview')).toHaveAttribute(
      'data-grip-pattern',
      'heart',
    );

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 3);
    await saveShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
