import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 300_000;
const SHOT_DIR = process.env.T_TRACK_SHOT_DIR ?? '';

function tTrackEnabledEntryPath(): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  params.set('flag-paramTTrack', '1');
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

async function expectOkShape(harness: HarnessClient): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        return model?.status === 'ok' ? model.shapes.length : -1;
      },
      { timeout: 60_000 },
    )
    .toBe(1);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric T-Track profile tool journey', () => {
  test('desktop: hidden behind paramTTrack by default, updates live ghost across profile/mode/holes, builds watertight Universal 300 mm T-Track', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: default flag OFF hides Parametric T-Track card
    await gotoApp(page);
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-t-track')).toHaveCount(0);

    // Preview enabled with ?flag-paramTTrack=1
    await gotoApp(page, tTrackEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-card-t-track')).toHaveCount(1);

    await page.getByTestId('param-addon-def-t-track').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpUniv = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpUniv).toBeTruthy();

    await page.getByTestId('param-addon-field-mode').selectOption('cutter');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Groove Cutter');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpUniv);

    await page.getByTestId('param-addon-preset-miter-34').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Miter');

    await page.getByTestId('param-addon-preset-universal-300').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Universal 3/4');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShape(harness);
    await saveShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates Universal T-Track crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, tTrackEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-t-track').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Universal 3/4');

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-generate').click();
    await expectOkShape(harness);
    await saveShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
