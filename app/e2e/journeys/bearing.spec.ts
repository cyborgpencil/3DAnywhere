import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 300_000;
const SHOT_DIR = process.env.BEARING_SHOT_DIR ?? '';

function entryPath(extraFlags: Readonly<Record<string, string>> = {}): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  for (const [k, v] of Object.entries(extraFlags)) params.set(k, v);
  return `${pathname || '/'}?${params.toString()}`;
}

function bearingFlagEntryPath(): string {
  return entryPath({ 'flag-paramBearingsGears': '1' });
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

async function expectBearingBodies(harness: HarnessClient, count: number): Promise<void> {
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

test.describe('Parametric Ball Bearing (623..6201 + Custom) journey', () => {
  test('desktop: hidden behind paramBearingsGears by default, switches 623/688/custom/6201 presets with live ghost, builds 9-body 6201', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: opt-out URL hides Ball Bearing (paramBearingsGears default-ON since Q-269)
    await gotoApp(page, entryPath({ 'flag-paramBearingsGears': '0' }));
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-bearing')).toHaveCount(0);

    await gotoApp(page, bearingFlagEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-card-bearing')).toHaveCount(1);

    await page.getByTestId('param-addon-def-bearing').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpDefault = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpDefault).toBeTruthy();

    await page.getByTestId('param-addon-slider-easeGap').fill('0.35');
    await expect(page.getByTestId('param-addon-summary')).toContainText('0.35 mm/side');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpDefault);

    await page.getByTestId('param-addon-field-shields').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('ZZ shields');
    await page.getByTestId('param-addon-field-cage').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('+ cage');
    await page.getByTestId('param-addon-field-engraveGap').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('engraved');

    await page.getByTestId('param-addon-preset-bearing-608-pip').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Separate bodies: 9');

    const sizeSelect = page.getByTestId('param-addon-field-sizePreset');
    await expect(sizeSelect.locator('option')).toHaveCount(11);
    await sizeSelect.selectOption('623');
    await expect(page.getByTestId('param-addon-summary')).toContainText(
      '623 Print in place: 3 x 10 x 4 mm',
    );
    await expect(page.getByTestId('param-addon-summary')).toContainText('Separate bodies: 9');

    await sizeSelect.selectOption('688');
    await expect(page.getByTestId('param-addon-summary')).toContainText(
      '688 Print in place: 8 x 16 x 5 mm',
    );
    await expect(page.getByTestId('param-addon-summary')).toContainText('Separate bodies: 12');

    await page.getByTestId('param-addon-field-width').fill('6');
    await expect(sizeSelect).toHaveValue('custom');
    await expect(page.getByTestId('param-addon-summary')).toContainText(
      'Custom bearing Print in place: 8 x 16 x 6 mm',
    );

    await sizeSelect.selectOption('6201');
    await expect(page.getByTestId('param-addon-summary')).toContainText(
      '6201 Print in place: 12 x 32 x 10 mm',
    );
    await expect(page.getByTestId('param-addon-summary')).toContainText('Separate bodies: 9');

    await page.getByTestId('param-addon-generate').click();
    await expectBearingBodies(harness, 9);
    await saveShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates 12-body 688 bearing crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, bearingFlagEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-bearing').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Separate bodies: 9');

    await page.getByTestId('param-addon-preset-bearing-688-pip').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText(
      '688 Print in place: 8 x 16 x 5 mm',
    );
    await expect(page.getByTestId('param-addon-summary')).toContainText('Separate bodies: 12');

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-generate').click();
    await expectBearingBodies(harness, 12);
    await saveShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
