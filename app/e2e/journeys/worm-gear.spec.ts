import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 300_000;
const SHOT_DIR = process.env.WORM_GEAR_SHOT_DIR ?? '';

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

async function expectTwoWormGearSolids(
  harness: HarnessClient,
  expectedWheelOd = 48.0,
  expectedWormLen?: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const snap = await harness.readHarnessState();
        const model = snap.model;
        if (snap.modelMeshCount !== 2 || model?.status !== 'ok' || model.shapes.length !== 2) {
          return `count=${String(snap.modelMeshCount)} status=${model?.status ?? 'none'} shapes=${String(model?.shapes.length ?? 0)}`;
        }
        const wheel = model.shapes[0]?.boundingBoxMm;
        const worm = model.shapes[1]?.boundingBoxMm;
        if (!wheel || !worm) return 'missing-bbox';
        const wheelOd = Math.round((wheel.max.x - wheel.min.x) * 10) / 10;
        const wormCenterY = Math.round((worm.min.y + worm.max.y) * 0.5 * 10) / 10;
        const wormLen = Math.round((worm.max.x - worm.min.x) * 10) / 10;
        const wheelOk = Math.abs(wheelOd - expectedWheelOd) < 0.4;
        const centerOk = Math.abs(wormCenterY - 30.2) < 0.8;
        const lenOk = expectedWormLen === undefined || Math.abs(wormLen - expectedWormLen) < 0.4;
        return wheelOk && centerOk && lenOk
          ? 'ok'
          : `wheelOd=${String(wheelOd)} wormCenterY=${String(wormCenterY)} wormLen=${String(wormLen)}`;
      },
      { timeout: 90_000 },
    )
    .toBe('ok');
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Cylindrical Worm & Wheel journey', () => {
  test('desktop: live ghost, ratio & self-locking readout, 30:1 cylindrical worm & wheel solids', async ({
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
    await page.getByTestId('param-addon-field-gearType').selectOption('worm');

    const panel = page.getByTestId('param-addon-panel');
    const summary = page.getByTestId('param-addon-summary');
    await expect(summary).toContainText('Ratio 30:1');
    await expect(summary).toContainText('Lead γ=5.71°');
    await expect(summary).toContainText('a=30 mm');
    await expect(summary).toContainText('30.2 mm');
    await expect(summary).toContainText(/not a dependable brake/i);
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpDefault = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpDefault).toBeTruthy();

    await page.getByTestId('param-addon-field-wormStarts').fill('2');
    await page.getByTestId('param-addon-field-wormStarts').press('Enter');
    await expect(summary).toContainText('Ratio 15:1');
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpDefault);

    await page.getByTestId('param-addon-preset-worm-30-1-m15').click();
    await expect(summary).toContainText('Ratio 30:1');

    await page.getByTestId('param-addon-field-wormType').selectOption('single-enveloping');
    await expect(summary).toContainText('Single-enveloping');
    await expect(summary).toContainText('dt=48 mm');
    await expect(summary).toContainText('rt=6 mm');
    await expect(summary).toContainText('wrap=75°');
    const fpSingleEnv = await panel.getAttribute('data-ghost-fingerprint');
    await page.getByTestId('param-addon-field-wheelWrapAngleDeg').fill('60');
    await page.getByTestId('param-addon-field-wheelWrapAngleDeg').press('Enter');
    await expect(summary).toContainText('wrap=60°');
    await expect
      .poll(async () => panel.getAttribute('data-ghost-fingerprint'))
      .not.toBe(fpSingleEnv);

    await page.getByTestId('param-addon-preset-worm-single-env-30-1').click();
    await expect(summary).toContainText('wrap=75°');

    await page.getByTestId('param-addon-field-wormType').selectOption('double-enveloping');
    await expect(summary).toContainText('Double-enveloping');
    await expect(summary).toContainText('4.0 teeth in contact');
    await expect(summary).toContainText(/alignment required/i);
    const fpDoubleEnv = await panel.getAttribute('data-ghost-fingerprint');
    await page.getByTestId('param-addon-field-wormWrapAngleDeg').fill('40');
    await page.getByTestId('param-addon-field-wormWrapAngleDeg').press('Enter');
    await expect(summary).toContainText('wrap=40°');
    await expect
      .poll(async () => panel.getAttribute('data-ghost-fingerprint'))
      .not.toBe(fpDoubleEnv);

    await page.getByTestId('param-addon-preset-worm-double-env-30-1').click();
    await expect(summary).toContainText('Double-enveloping');
    await expect(summary).toContainText('wrap=48°');

    await page.getByTestId('param-addon-generate').click();
    await expectTwoWormGearSolids(harness, 49.5, 18.3);
    await page.keyboard.press('f');
    await page.waitForTimeout(400);
    await saveShot(page, 'app-01-desktop.png');

    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates 30:1 cylindrical worm & wheel crease-safe within left pane', async ({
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
    await page.getByTestId('param-addon-preset-worm-double-env-30-1').click();

    await expect(page.getByTestId('param-addon-summary')).toContainText('Double-enveloping');

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    const genBtn = page.getByTestId('param-addon-generate');
    const genBox = await genBtn.boundingBox();
    if (genBox) expect(genBox.height).toBeGreaterThanOrEqual(44);

    await genBtn.click();
    await expectTwoWormGearSolids(harness, 49.5, 18.3);
    await page.keyboard.press('f');
    await page.waitForTimeout(400);
    await saveShot(page, 'app-02-inner.png');

    expect(errors).toEqual([]);
  });
});
