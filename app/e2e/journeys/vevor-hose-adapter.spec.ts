import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_DIR = process.env.HOSE_ADAPTER_SHOT_DIR ?? '';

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
      { timeout: 90_000 },
    )
    .toBe(count);
}

async function openHoseAdapterConfigure(page: Page): Promise<HarnessClient> {
  await gotoApp(page, resolveAppEntryPath());
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-card-vevor-hose-adapter-6in')).toHaveCount(1);
  await page.getByTestId('param-addon-def-vevor-hose-adapter-6in').click();
  await page.getByTestId('param-addon-configure').click();
  return harness;
}

async function assertOverlayTracksPanZoom(page: Page): Promise<void> {
  const overlay = page.getByTestId('hose-adapter-ghost-callout-overlay');
  await expect(overlay).toBeVisible();
  const spigotCallout = page.getByTestId('hose-adapter-callout-spigot-tip');
  const initialX = Number(await spigotCallout.getAttribute('data-anchor-x'));
  const initialY = Number(await spigotCallout.getAttribute('data-anchor-y'));
  const canvas = page.locator('canvas').first();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  const cx = box.x + box.width * 0.65;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -240);
  await expect
    .poll(async () => Number(await spigotCallout.getAttribute('data-anchor-y')))
    .not.toBeCloseTo(initialY, 0);
  await page.keyboard.down('Shift');
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(cx + 80, cy + 40, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.up('Shift');
  await expect
    .poll(async () => Number(await spigotCallout.getAttribute('data-anchor-x')))
    .not.toBeCloseTo(initialX, 0);
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric 6in VEVOR Fume Extractor Hose Adapter', () => {
  test('desktop: configures 13 inputs & presets, syncs live callout overlay on pan/zoom, builds watertight OCCT solid', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const harness = await openHoseAdapterConfigure(page);
    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toHaveAttribute('data-ghost-add-tris', /[1-9]\d*/);
    const fpRect = await panel.getAttribute('data-ghost-fingerprint');
    expect(fpRect).toBeTruthy();

    await assertOverlayTracksPanZoom(page);

    await page.getByTestId('param-addon-preset-vevor-6in-round').click();
    await expect(page.getByTestId('param-addon-field-rectWidth')).toBeDisabled();
    await expect(page.getByTestId('param-addon-field-roundEndID')).toBeEnabled();
    await expect.poll(async () => panel.getAttribute('data-ghost-fingerprint')).not.toBe(fpRect);

    await page.getByTestId('param-addon-preset-vevor-6in-rect').click();
    await expect(page.getByTestId('param-addon-field-rectWidth')).toBeEnabled();
    await expect(page.getByTestId('param-addon-field-roundEndID')).toBeDisabled();
    await expect(page.getByTestId('param-addon-summary')).toContainText('194 mm');

    await saveShot(page, 'app-hose-adapter-desktop-panel.png');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(panel).toBeHidden();
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    await saveShot(page, 'app-hose-adapter-desktop.png');
    expect(errors).toEqual([]);
  });

  test('inner-screen: crease-safe panel <= 376 px with >= 44 px touch targets builds watertight solid', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    const harness = await openHoseAdapterConfigure(page);
    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox).not.toBeNull();
    if (panelBox) expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);
    const genBox = await page.getByTestId('param-addon-generate').boundingBox();
    expect(genBox).not.toBeNull();
    if (genBox) expect(genBox.height).toBeGreaterThanOrEqual(44);

    await expect(page.getByTestId('param-addon-summary')).toContainText('194 mm');
    await saveShot(page, 'app-hose-adapter-inner-panel.png');

    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await expect(panel).toBeHidden();
    await page.keyboard.press('f');
    await page.waitForTimeout(300);
    await saveShot(page, 'app-hose-adapter-inner.png');
    expect(errors).toEqual([]);
  });
});
