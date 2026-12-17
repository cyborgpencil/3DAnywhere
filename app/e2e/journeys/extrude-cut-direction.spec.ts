import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, type InputDriver } from '../drivers';
import { closeSelectOptions, openSelectOptions } from '../drivers/selectOptions';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function drawRect(
  page: Page,
  driver: InputDriver,
  a: { dx: number; dy: number },
  b: { dx: number; dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(a);
  await driver.tap(b);
  await page.getByTestId('tool-popup-apply').click();
}

type Harness = ReturnType<typeof createHarnessClient>;

/** A 50 x 30 x 10 mm block on XY, then a small sketch on the Bottom plane (normal -Z, away from the block). */
async function blockAndBottomSketch(
  page: Page,
  driver: InputDriver,
  harness: Harness,
): Promise<number> {
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);
  await drawRect(page, driver, { dx: -100, dy: -60 }, { dx: 100, dy: 60 });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await page.getByTestId('extrude-apply').click();
  await expect
    .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
      timeout: 60_000,
    })
    .toBe(1);
  const volume = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
  expect(volume).toBeGreaterThan(0);

  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-draw').click();
  await page.getByTestId('bottom-tab-add').click();
  await page.getByTestId('new-sketch-plane-xy-bottom').click();
  await drawRect(page, driver, { dx: -40, dy: -20 }, { dx: 40, dy: 20 });
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-panel')).toBeVisible();
  await page.getByTestId('extrude-op-cut').click();
  return volume;
}

test.describe('Extrude Cut (live bug: Rebuild failed, cut left volume unchanged)', () => {
  test('a one-sided Cut from a plane facing away from the body runs into the body', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    test.setTimeout(KERNEL_WAIT_MS + 120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    try {
      const before = await blockAndBottomSketch(page, driver, harness);
      await expect(page.getByTestId('rebuild-failed-banner')).toHaveCount(0);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
          timeout: 60_000,
        })
        .toBeLessThan(before);
      await expect(page.getByTestId('rebuild-failed-banner')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('a Cut that removes nothing shows Rebuild failed only after OK and keeps the panel open', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    test.setTimeout(KERNEL_WAIT_MS + 120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    try {
      const before = await blockAndBottomSketch(page, driver, harness);
      // Flip so the cut runs away from the block: the live preview cannot build.
      await page.getByTestId('extrude-direction-flip').click();
      await page.waitForTimeout(2500);
      await expect(page.getByTestId('rebuild-failed-banner')).toHaveCount(0);
      await expect(page.getByTestId('extrude-panel')).toBeVisible();

      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('rebuild-failed-banner')).toBeVisible();
      await expect(page.getByTestId('rebuild-failed-message')).toContainText('removed no material');
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      expect((await harness.readHarnessState()).model?.shapes[0]?.volumeMm3).toBeCloseTo(before, 3);

      // Cancel clears the report and closes the panel without adding anything.
      await page.getByTestId('extrude-cancel').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      await expect(page.getByTestId('rebuild-failed-banner')).toHaveCount(0);
    } finally {
      await driver.dispose();
    }
  });

  test('X-ray turns on by itself while a tool preview is open and returns on Cancel (spb2-06)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    test.setTimeout(KERNEL_WAIT_MS + 120_000);
    await gotoApp(page);
    const driver = await createInputDriver(page, info);
    const harness = createHarnessClient(page);
    try {
      await blockAndBottomSketch(page, driver, harness);
      // The X-ray auto tag shows in the Select click+hold menu while the tool is open.
      await openSelectOptions(page);
      await expect(page.getByTestId('select-xray-auto')).toBeVisible({ timeout: 60_000 });
      // The user's own X-ray toggle is untouched.
      await expect(page.getByTestId('select-xray')).toHaveAttribute('aria-pressed', 'false');
      await closeSelectOptions(page);
      await page.getByTestId('extrude-cancel').click();
      await openSelectOptions(page);
      await expect(page.getByTestId('select-xray-auto')).toHaveCount(0);
      await expect(page.getByTestId('select-xray')).toHaveAttribute('aria-pressed', 'false');
      await closeSelectOptions(page);
    } finally {
      await driver.dispose();
    }
  });
});
