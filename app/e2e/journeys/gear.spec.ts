import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 300_000;
const SHOT_DIR = process.env.GEAR_SHOT_DIR ?? '';

function entryPath(extraFlags: Readonly<Record<string, string>> = {}): string {
  const base = resolveAppEntryPath();
  const [pathname, rawSearch = ''] = base.split('?');
  const params = new URLSearchParams(rawSearch);
  if (!params.has('3da-test')) params.set('3da-test', '1');
  for (const [k, v] of Object.entries(extraFlags)) params.set(k, v);
  return `${pathname || '/'}?${params.toString()}`;
}

function gearFlagEntryPath(): string {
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

async function expectOneGearSolidWithOd(harness: HarnessClient, odMm: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const model = (await harness.readHarnessState()).model;
        if (model?.status !== 'ok' || model.shapes.length !== 1) return -1;
        const b = model.shapes[0]?.boundingBoxMm;
        return b ? Math.round((b.max.x - b.min.x) * 10) / 10 : -1;
      },
      { timeout: 60_000 },
    )
    .toBeCloseTo(odMm, 1);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Spur Gear (ISO 53 involute) journey', () => {
  test('desktop: gated by paramBearingsGears, live ghost + undercut warn + 20T m1.5 D-flat 33 mm OD solid', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, entryPath());
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-panel')).toBeVisible();
    await expect(page.getByTestId('param-addon-card-gear')).toHaveCount(0);

    await gotoApp(page, gearFlagEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await expect(page.getByTestId('param-addon-card-gear')).toHaveCount(1);

    await page.getByTestId('param-addon-def-gear').click();
    await page.getByTestId('param-addon-configure').click();

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpDefault = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpDefault).toBeTruthy();

    await page.getByTestId('param-addon-slider-easeBacklash').fill('0.25');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Ease backlash 0.25 mm');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpDefault);

    await page.getByTestId('param-addon-field-teeth').fill('12');
    await expect(page.getByTestId('param-addon-summary')).toContainText('Undercut warning');

    await page.getByTestId('param-addon-field-gearType').selectOption('helical');
    await expect(page.getByTestId('param-addon-field-helixAngle')).toBeVisible();
    await expect(page.getByTestId('param-addon-field-helixHand')).toBeVisible();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Helical');
    const fpHelical = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpHelical).not.toBe(fpDefault);

    await page.getByTestId('param-addon-preset-spur-20t-nema17').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Outside Ø 33 mm');
    await expect(page.getByTestId('param-addon-summary')).toContainText('5 mm D-flat');

    await page.getByTestId('param-addon-generate').click();
    await expectOneGearSolidWithOd(harness, 33.0);
    await saveShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates 36.1 mm 20T Herringbone chevron gear crease-safe within left pane', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page, gearFlagEntryPath());
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await waitForKernel(page);

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await page.getByTestId('rail-part-more').click();
    await page.getByTestId('part-more-param-addon').click();
    await page.getByTestId('param-addon-def-gear').click();
    await page.getByTestId('param-addon-configure').click();
    await page.getByTestId('param-addon-preset-herringbone-20t-25deg').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Herringbone 25°');

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await page.getByTestId('param-addon-generate').click();
    await expectOneGearSolidWithOd(harness, 36.1);
    await saveShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
