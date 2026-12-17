import { expect, test, type Page } from '@playwright/test';
import {
  createHarnessClient,
  createInputDriver,
  gotoApp,
  type HarnessClient,
  type InputDriver,
} from '../drivers';
import { pickSelectMode } from '../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function readSingleSolidMetrics(
  harness: HarnessClient,
  predicate: (vol: number, maxZ: number) => boolean,
): Promise<{ readonly volumeMm3: number; readonly maxZ: number }> {
  let latest: { readonly volumeMm3: number; readonly maxZ: number } = { volumeMm3: 0, maxZ: 0 };
  await expect
    .poll(
      async () => {
        const m = (await harness.readHarnessState()).model;
        if (m?.status !== 'ok' || m.shapes.length !== 1) return false;
        const s = m.shapes[0];
        if (!s) return false;
        latest = { volumeMm3: s.volumeMm3, maxZ: s.boundingBoxMm.max.z };
        return predicate(latest.volumeMm3, latest.maxZ);
      },
      { timeout: 60_000 },
    )
    .toBe(true);
  return latest;
}

async function seedBox40(
  page: Page,
  driver: InputDriver,
  harness: HarnessClient,
): Promise<{ readonly volumeMm3: number; readonly maxZ: number }> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -80, dy: 80 });
  await driver.tap({ dx: 80, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  return readSingleSolidMetrics(harness, (vol, maxZ) => vol > 10_000 && maxZ > 5);
}

async function clickTopFaceOnBox(page: Page): Promise<void> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  await pickSelectMode(page, 'face');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 - 25);
}

test.use({ actionTimeout: 15_000 });

test.describe('3D Text / Emboss & Deboss (flag textEmboss: false)', () => {
  test('is hidden from Sketch Shapes and Part More by default', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse default-OFF flag check.');
    test.setTimeout(120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await page.getByTestId('rail-shapes').click();
      await expect(page.getByTestId('shapes-flyout')).toBeVisible();
      await expect(page.getByTestId('shapes-text')).toHaveCount(0);
      await page.keyboard.press('Escape');

      await harness.startKernel();
      await waitForKernel(page);
      await seedBox40(page, driver, harness);
      await page.getByTestId('rail-part-more').click();
      await expect(page.getByTestId('part-more-flyout')).toBeVisible();
      await expect(page.getByTestId('part-more-text-emboss')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('supports Sketch outlines + New body and Part face Emboss + Deboss with Undo on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse 3D Text journey.');
    test.setTimeout(180_000);
    await gotoApp(page, '/?3da-test=1&flag-textEmboss=1');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await waitForKernel(page);

      // 1. Sketch -> Shapes -> Text preview, apply Sketch outlines, Undo cleanly.
      await page.getByTestId('rail-shapes').click();
      await page.getByTestId('shapes-text').click();
      await expect(page.getByTestId('text-emboss-panel')).toBeVisible();
      await page.getByTestId('text-emboss-input').fill('3DA');
      await expect(page.getByTestId('text-emboss-preview-loop').first()).toBeVisible();
      await page.getByTestId('text-emboss-apply').click();
      await expect(page.getByTestId('text-emboss-panel')).toHaveCount(0);
      await page.keyboard.press('Control+z');

      // 2. Sketch -> Shapes -> Text -> New body extrude produces 1 watertight solid.
      await page.getByTestId('rail-shapes').click();
      await page.getByTestId('shapes-text').click();
      await expect(page.getByTestId('text-emboss-panel')).toBeVisible();
      await page.getByTestId('text-emboss-input').fill('O');
      await page.getByTestId('text-emboss-mode-new-body').click();
      await page.getByTestId('text-emboss-depth').fill('2');
      await page.getByTestId('text-emboss-apply').click();
      await expect(page.getByTestId('text-emboss-panel')).toHaveCount(0);
      await readSingleSolidMetrics(
        harness,
        (vol, maxZ) => vol > 10 && vol < 5000 && Math.abs(maxZ - 2) < 0.2,
      );

      // 3. Part mode: seed block, Emboss "A8" (+1.5 mm), single Undo, then Deboss (-1.5 mm).
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await waitForKernel(page);
      const base = await seedBox40(page, driver, harness);
      await clickTopFaceOnBox(page);
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-text-emboss').click();
      await expect(page.getByTestId('text-emboss-panel')).toBeVisible();
      await expect(page.getByTestId('text-emboss-face-label')).not.toHaveText(
        'No planar face selected',
      );
      await page.getByTestId('text-emboss-input').fill('A8');
      await page.getByTestId('text-emboss-mode-emboss').click();
      await page.getByTestId('text-emboss-depth').fill('1.5');
      await page.getByTestId('text-emboss-apply').click();
      await expect(page.getByTestId('text-emboss-panel')).toHaveCount(0);
      await readSingleSolidMetrics(
        harness,
        (vol, maxZ) => vol > base.volumeMm3 + 20 && Math.abs(maxZ - (base.maxZ + 1.5)) < 0.2,
      );

      await page.keyboard.press('Control+z');
      await readSingleSolidMetrics(
        harness,
        (vol, maxZ) => Math.abs(vol - base.volumeMm3) < 5 && Math.abs(maxZ - base.maxZ) < 0.1,
      );

      await clickTopFaceOnBox(page);
      await page.getByTestId('rail-part-more').click();
      await page.getByTestId('part-more-text-emboss').click();
      await page.getByTestId('text-emboss-input').fill('A8');
      await page.getByTestId('text-emboss-mode-deboss').click();
      await page.getByTestId('text-emboss-depth').fill('1.5');
      await page.getByTestId('text-emboss-apply').click();
      await expect(page.getByTestId('text-emboss-panel')).toHaveCount(0);
      await readSingleSolidMetrics(
        harness,
        (vol, maxZ) => vol < base.volumeMm3 - 20 && Math.abs(maxZ - base.maxZ) < 0.2,
      );
    } finally {
      await driver.dispose();
    }
  });

  test('keeps Text / Emboss panel crease-safe on the inner screen (752x835)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen crease test.');
    await gotoApp(page, '/?3da-test=1&flag-textEmboss=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('rail-shapes').click();
    await page.getByTestId('shapes-text').click();
    const panel = page.getByTestId('text-emboss-panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x + box.width).toBeLessThanOrEqual(376);
    }
  });
});
