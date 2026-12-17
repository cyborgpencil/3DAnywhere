import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 300_000;
const SHOT_DIR = process.env.T_TRACK_INSERT_SHOT_DIR ?? '';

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

test.describe('Parametric T-Track Insert tool journey', () => {
  test('desktop: hidden behind paramTTrack by default, updates live ghost across types/profiles/fasteners, builds watertight 80 mm insert plate', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // Guard check: opt-out URL hides T-Track Inserts (paramTTrack default-ON since Q-269)
    await gotoApp(
      page,
      tTrackEnabledEntryPath().replace('flag-paramTTrack=1', 'flag-paramTTrack=0'),
    );
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-t-track-insert')).toHaveCount(0);

    await gotoApp(page, tTrackEnabledEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-card-t-track-insert')).toHaveCount(1);

    await page.getByTestId('param-addon-def-t-track-insert').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpPlate = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpPlate).toBeTruthy();

    await page.getByTestId('param-addon-field-insertType').selectOption('hold-down');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Hold-Down Clamp');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpPlate);

    await page.getByTestId('param-addon-preset-stop-block').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Stop Block');

    await page.getByTestId('param-addon-preset-insert-plate-80').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Threaded Insert Plate');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShape(harness);
    await saveShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates 80 mm Insert Plate crease-safe within left pane', async ({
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
    await page.getByTestId('param-addon-def-t-track-insert').click();
    await page.getByTestId('param-addon-configure').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Threaded Insert Plate');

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
