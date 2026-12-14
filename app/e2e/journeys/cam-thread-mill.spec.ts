import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const FOLD_SAFE_RIGHT_PX = 368.5;

async function seedBodyAndEnterCam(
  page: Page,
  testInfo: Parameters<typeof createInputDriver>[1],
  query: string,
) {
  await gotoApp(page, query);
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -40, dy: 40 });
  await driver.tap({ dx: 40, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.keyboard.press('Alt+6');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
}

async function assertCreaseClearAndTouchSize(panel: Locator, primaryBtn: Locator): Promise<void> {
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.x + box.width).toBeLessThanOrEqual(FOLD_SAFE_RIGHT_PX);
  }
  const btnBox = await primaryBtn.boundingBox();
  expect(btnBox).not.toBeNull();
  if (btnBox) {
    expect(btnBox.height).toBeGreaterThanOrEqual(44);
  }
}

test.describe('CAM Thread Milling (camThreadMill flag)', () => {
  test.use({ actionTimeout: 15_000 });

  test('shows Thread Mill operation by default and allows flag-camThreadMill=0 opt-out', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Default flag check runs on desktop-mouse');
    }
    await seedBodyAndEnterCam(page, testInfo, '/?3da-test=1&flag-camThreadMill=0');
    await page.getByTestId('rail-cam-ops25d').click();
    await expect(page.getByTestId('cam-25d-panel')).toBeVisible();
    await expect(page.getByTestId('cam-25d-kind-thread-mill')).toHaveCount(0);
    await page.getByTestId('cam-25d-close').click();
  });

  test('generates Internal + External helical Thread Mill toolpaths and blocks oversized internal bores by default', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Desktop thread-mill workflow runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    await seedBodyAndEnterCam(page, testInfo, '/?3da-test=1');

    // 1. Open 2.5D Operations and select Thread Mill (auto-selects T5 thread mill).
    await page.getByTestId('rail-cam-ops25d').click();
    await expect(page.getByTestId('cam-25d-panel')).toBeVisible();
    await page.getByTestId('cam-25d-kind-thread-mill').click();
    await expect(page.getByTestId('cam-thread-mill-fields')).toBeVisible();
    await expect(page.getByTestId('cam-25d-tool')).toHaveValue('tool-thread-m6');

    // Oversized internal bore check: Major Ø 6 mm with Ø6 mm cutter shows warning & disables Generate.
    await page.getByTestId('cam-thread-major-dia').fill('6');
    await page.getByTestId('cam-thread-pitch').fill('1.5');
    await expect(page.getByTestId('cam-thread-warning')).toContainText('does not fit');
    await expect(page.getByTestId('cam-25d-generate')).toBeDisabled();

    await page.getByTestId('cam-thread-major-dia').fill('10');
    await page.getByTestId('cam-thread-pitch').fill('1.5');
    await expect(page.getByTestId('cam-25d-generate')).toBeEnabled();
    await page.getByTestId('cam-thread-end-z').fill('3');
    await page.getByTestId('cam-thread-passes').fill('2');
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toContainText('2 pass(es)', {
      timeout: 25_000,
    });

    // 2. Open Post .nc and verify Carvera Air helical arc output + Linter PASS.
    await page.getByTestId('cam-25d-post').click();
    await expect(page.getByTestId('cam-post-panel')).toBeVisible();
    await expect(page.getByTestId('cam-post-linter-badge')).toContainText('Linter PASS');
    await expect(page.getByTestId('cam-post-gcode-preview')).toContainText('type=thread');
    await expect(page.getByTestId('cam-post-gcode-preview')).toContainText('T5 M6');
    await expect(page.getByTestId('cam-post-gcode-preview')).toContainText('G3 X');
    await page.getByTestId('cam-post-close').click();

    // 3. Reopen 2.5D, switch to External climb -> G2 helix + Linter PASS.
    await page.getByTestId('rail-cam-ops25d').click();
    await expect(page.getByTestId('cam-thread-mill-fields')).toBeVisible();
    await page.getByTestId('cam-thread-kind-external').click();
    await page.getByTestId('cam-thread-major-dia').fill('12');
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toContainText('2 pass(es)', {
      timeout: 25_000,
    });
    await page.getByTestId('cam-25d-post').click();
    await expect(page.getByTestId('cam-post-linter-badge')).toContainText('Linter PASS');
    await expect(page.getByTestId('cam-post-gcode-preview')).toContainText('G2 X');
    await page.getByTestId('cam-post-close').click();
  });

  test('keeps Thread Mill panel clear of inner-screen crease with >=44px touch targets', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen crease layout check runs on inner-screen-touch');
    }
    test.setTimeout(90_000);
    await seedBodyAndEnterCam(page, testInfo, '/?3da-test=1');

    await page.getByTestId('rail-cam-ops25d').click();
    await expect(page.getByTestId('cam-25d-panel')).toBeVisible();
    await page.getByTestId('cam-25d-kind-thread-mill').click();
    await expect(page.getByTestId('cam-thread-mill-fields')).toBeVisible();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-25d-panel'),
      page.getByTestId('cam-25d-generate'),
    );
  });
});
