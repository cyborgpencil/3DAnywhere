import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;
const SHOT_BASE = process.env.PARAM_GEN_SHOT_BASE ?? '';

async function saveTopicShot(page: Page, topicDir: string, name: string): Promise<void> {
  if (!SHOT_BASE) return;
  const dir = join(SHOT_BASE, topicDir);
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name) });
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

async function openLibraryCard(page: Page, defId: string): Promise<void> {
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId(`param-addon-card-${defId}`).click();
  await page.getByTestId('param-addon-configure').click();
}

test.use({ actionTimeout: 15_000 });

test.describe('Parametric Generators batch journey', () => {
  test('desktop: generates L-Bracket, Hose Connector, Clamps, Track Slides, and Clip with real OCCT kernel', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(300_000);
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

    // 1. L-Bracket with bridged mounting disc (1 body)
    await openLibraryCard(page, 'l-bracket');
    await page.getByTestId('param-addon-preset-disc-bridge').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('Disc ON (bridge)');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    await saveTopicShot(page, 'l-bracket-gen', 'app-01-l-bracket.png');

    // 2. Hose Connector (Round -> Square + flange, total 2 bodies)
    await openLibraryCard(page, 'hose-connector');
    await page.getByTestId('param-addon-preset-round-to-square').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('End A round');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 2);
    await saveTopicShot(page, 'hose-connector', 'app-01-hose-connector.png');

    // 3. Clamps (C-Clamp with M8 bolt & nut = +3 bodies -> 5)
    await openLibraryCard(page, 'clamps');
    await page.getByTestId('param-addon-preset-c-clamp-50').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('3 bodies');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 5);
    await saveTopicShot(page, 'clamps', 'app-01-clamps.png');

    // 4. Track Slides (Track Saw Sled with M5 clamp = +3 bodies -> 8)
    await openLibraryCard(page, 'track-slides');
    await page.getByTestId('param-addon-preset-track-saw-sled').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('track-saw');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 8);
    await saveTopicShot(page, 'track-slides', 'app-01-track-slides.png');

    // 5. Clip Generator (Rugged contoured clip = +1 body -> 9)
    await openLibraryCard(page, 'clip-gen');
    await page.getByTestId('param-addon-preset-rugged-clip').click();
    await expect(page.getByTestId('param-addon-summary')).toContainText('rugged-clip');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 9);
    await saveTopicShot(page, 'clip-gen', 'app-01-clip-gen.png');

    // Verify Lay flat for 3D print remains ON by default
    await page.getByTestId('bottom-files').click();
    await expect(page.getByTestId('files-export-lay-flat')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    expect(errors).toEqual([]);
  });

  test('inner-screen: generates L-Bracket crease-safe', async ({ page }, testInfo) => {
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
    await openLibraryCard(page, 'l-bracket');

    const panel = page.getByTestId('param-addon-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(376);

    await saveTopicShot(page, 'l-bracket-gen', 'app-02-inner-l-bracket.png');
    await page.getByTestId('param-addon-generate').click();
    await expectOkShapes(harness, 1);
    expect(errors).toEqual([]);
  });
});
