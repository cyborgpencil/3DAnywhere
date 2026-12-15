import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function saveShot(page: Page, name: string): Promise<void> {
  const dir = process.env.BOTTOM_RAIL_SHOT_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, name) });
}

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function generateRuggedBox(
  page: Page,
  harness: ReturnType<typeof createHarnessClient>,
): Promise<void> {
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await waitForKernel(page);
  await page.getByTestId('rail-part-more').click();
  await page.getByTestId('part-more-param-addon').click();
  await expect(page.getByTestId('param-addon-panel')).toBeVisible();
  await page.getByTestId('param-addon-def-rugged-box').click();
  await page.getByTestId('param-addon-configure').click();
  await page.getByTestId('param-addon-generate').click();
  await expect(page.getByTestId('param-addon-panel')).toHaveCount(0);
  await expect
    .poll(
      async () =>
        Number(await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')),
      {
        timeout: 120_000,
      },
    )
    .toBeGreaterThanOrEqual(8);
  await expect
    .poll(async () => (await harness.readDocument()).parametricObjects?.length ?? 0)
    .toBe(1);
}

test.use({ actionTimeout: 20_000 });

test.describe('Bottom Rail Option A Hybrid Feature Timeline', () => {
  test('desktop: collapses Rugged Box into 1 group chip, keeps Files pinned, supports expand/rollback/context actions', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse journey.');
    test.setTimeout(360_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    await generateRuggedBox(page, harness);

    // 1. Collapsed parametric group chip replaces 80+ sketch tabs; bottom-tabs does not overflow.
    const groupChip = page.locator('[data-testid^="bottom-timeline-group-"]').first();
    await expect(groupChip).toBeVisible();
    await expect(groupChip).toContainText('Rugged Storage Box');
    await expect(page.locator('[data-testid^="bottom-timeline-chip-"]')).toHaveCount(0);

    const navOverflow = await page.getByTestId('bottom-tabs').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(navOverflow.scrollWidth).toBeLessThanOrEqual(navOverflow.clientWidth + 1);

    // 2. Sticky Files + far-right Settings buttons stay inside the 1280x720 (and 1024x640) viewport,
    // Settings is absent from the right rail, and both menus open cleanly without bottom-rail overflow.
    await expect(page.locator('nav.rail--right [data-testid="rail-settings"]')).toHaveCount(0);
    const filesBtn = page.getByTestId('bottom-files');
    const settingsBtn = page.getByTestId('bottom-timeline-right').getByTestId('rail-settings');
    await expect(settingsBtn).toBeVisible();
    const rightEndTestId = await page
      .getByTestId('bottom-timeline-right')
      .locator('button')
      .evaluateAll((els) => els.at(-1)?.getAttribute('data-testid') ?? '');
    expect(rightEndTestId).toBe('rail-settings');

    const filesBox = await filesBtn.boundingBox();
    const settingsBox = await settingsBtn.boundingBox();
    expect(filesBox).not.toBeNull();
    expect(settingsBox).not.toBeNull();
    if (filesBox && settingsBox) {
      expect(filesBox.x).toBeGreaterThanOrEqual(0);
      expect(settingsBox.x).toBeGreaterThanOrEqual(filesBox.x + filesBox.width);
      expect(settingsBox.x + settingsBox.width).toBeLessThanOrEqual(1280);
    }

    await filesBtn.click();
    await expect(page.getByTestId('files-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('files-menu')).toHaveCount(0);

    await settingsBtn.click();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-menu')).toHaveCount(0);

    await page.setViewportSize({ width: 1024, height: 640 });
    const minOverflow = await page.getByTestId('bottom-tabs').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(minOverflow.scrollWidth).toBeLessThanOrEqual(minOverflow.clientWidth + 1);
    const minSettingsBox = await settingsBtn.boundingBox();
    expect(minSettingsBox).not.toBeNull();
    if (minSettingsBox) {
      expect(minSettingsBox.x + minSettingsBox.width).toBeLessThanOrEqual(1024);
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    // 3. Contextual action defaults to Animate Box for Rugged Storage Box.
    await expect(page.getByTestId('bottom-ctx-action-0')).toContainText('Animate Box');
    await expect(page.getByTestId('bottom-body-count')).toContainText('bodies');
    await saveShot(page, 'live-option-a-desktop-rugged-box.png');

    // 4. Expand & collapse group chip on click.
    await groupChip.click();
    await expect(page.locator('[data-testid^="bottom-timeline-chip-"]').first()).toBeVisible();
    await groupChip.click();
    await expect(page.locator('[data-testid^="bottom-timeline-chip-"]')).toHaveCount(0);

    // 5. Rollback step back rolls past the Rugged Box (0 solids), step forward restores it.
    await page.getByTestId('timeline-step-back').click();
    await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-solid-count', '0', {
      timeout: 60_000,
    });
    await expect(groupChip).toHaveClass(/bottom-timeline__chip--rolled/);
    await saveShot(page, 'live-option-a-desktop-rollback.png');

    await page.getByTestId('timeline-step-forward').click();
    await expect
      .poll(
        async () =>
          Number(await page.getByTestId('world-view-canvas').getAttribute('data-solid-count')),
        {
          timeout: 120_000,
        },
      )
      .toBeGreaterThanOrEqual(8);

    // 6. Contextual action updates in Sketch mode.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-sketch').click();
    await expect(page.getByTestId('bottom-ctx-action-0')).toContainText('Edit ');

    expect(errors).toEqual([]);
  });

  test('inner-screen: splits into two crease-safe pills flanking x=376 with >=44x44 touch targets and visible Files', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen touch journey.');
    test.setTimeout(360_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await gotoApp(page);
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();

    await generateRuggedBox(page, harness);

    const leftPill = page.getByTestId('bottom-timeline-left');
    const rightPill = page.getByTestId('bottom-timeline-right');
    const leftBox = await leftPill.boundingBox();
    const rightBox = await rightPill.boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    if (leftBox && rightBox) {
      expect(leftBox.x + leftBox.width).toBeLessThanOrEqual(368);
      expect(rightBox.x).toBeGreaterThanOrEqual(384);
      expect(rightBox.x + rightBox.width).toBeLessThanOrEqual(752);
    }

    await expect(page.locator('nav.rail--right [data-testid="rail-settings"]')).toHaveCount(0);
    const filesBox = await page.getByTestId('bottom-files').boundingBox();
    const settingsBtn = page.getByTestId('bottom-timeline-right').getByTestId('rail-settings');
    const settingsBox = await settingsBtn.boundingBox();
    expect(filesBox).not.toBeNull();
    expect(settingsBox).not.toBeNull();
    if (filesBox && settingsBox) {
      expect(filesBox.x).toBeGreaterThanOrEqual(384);
      expect(filesBox.x + filesBox.width).toBeLessThanOrEqual(752);
      expect(filesBox.width).toBeGreaterThanOrEqual(44);
      expect(filesBox.height).toBeGreaterThanOrEqual(44);
      expect(settingsBox.x).toBeGreaterThanOrEqual(filesBox.x + filesBox.width);
      expect(settingsBox.x + settingsBox.width).toBeLessThanOrEqual(752);
      expect(settingsBox.width).toBeGreaterThanOrEqual(44);
      expect(settingsBox.height).toBeGreaterThanOrEqual(44);
    }
    const rightOverflow = await rightPill.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(rightOverflow.scrollWidth).toBeLessThanOrEqual(rightOverflow.clientWidth + 1);

    const buttonRects = await page
      .getByTestId('bottom-tabs')
      .locator('button:visible')
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            testId: el.getAttribute('data-testid') ?? '',
            left: r.left,
            right: r.right,
            width: r.width,
            height: r.height,
          };
        }),
      );
    for (const r of buttonRects) {
      expect(r.width, `${r.testId} width >= 44`).toBeGreaterThanOrEqual(43.5);
      expect(r.height, `${r.testId} height >= 44`).toBeGreaterThanOrEqual(43.5);
      expect(r.left < 376 && r.right > 376, `${r.testId} crosses fold crease`).toBe(false);
    }

    await saveShot(page, 'live-option-a-inner-screen.png');
    await settingsBtn.tap();
    await expect(page.getByTestId('settings-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-menu')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
