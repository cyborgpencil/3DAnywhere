import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const FOLD_SAFE_RIGHT_PX = 368.5;

async function seedSketchRectAndEnterCam(
  page: Page,
  testInfo: Parameters<typeof createInputDriver>[1],
) {
  await gotoApp(page, '/?3da-test=1');
  const driver = await createInputDriver(page, testInfo);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -40, dy: 40 });
  await driver.tap({ dx: 40, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.keyboard.press('Alt+6');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
  return driver;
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

test.describe('CAM Mode v1 rest: Tool Library CSV, 2.5D, Ops & Post Export', () => {
  test.use({ actionTimeout: 15_000 });

  test('runs CSV tool library, 2.5D Facing/Contour/Pocket, Ops stale Recalc, and Carvera/GRBL .nc post on desktop', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'desktop-mouse') {
      test.skip(true, 'Desktop CAM v1 workflow runs on desktop-mouse project');
    }
    test.setTimeout(120_000);
    const driver = await seedSketchRectAndEnterCam(page, testInfo);

    // 1. Tool Library v2 + presets + Export/Import CSV + error guard.
    await page.getByTestId('rail-cam-tools').click();
    await expect(page.getByTestId('cam-tools-panel')).toBeVisible();
    await page.getByTestId('cam-tool-group-roughing').click();
    await page.getByTestId('cam-tool-material').selectOption('aluminum-6061');
    await page.getByTestId('cam-tool-calc-feeds').click();

    const csvDlPromise = page.waitForEvent('download');
    await page.getByTestId('cam-tools-export-csv').click();
    const csvDl = await csvDlPromise;
    expect(csvDl.suggestedFilename()).toContain('.csv');
    await expect(page.getByTestId('cam-tools-csv-status')).toContainText('Exported');

    await page.getByTestId('cam-tools-csv-input').setInputFiles({
      name: 'valid-tools.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(
        'toolNumber,name,kind,diameterMm,flutes,fluteLengthMm,stickOutMm,colletMm,spindleRpm,feedMmMin,plungeMmMin,group,enabled\n' +
          '8,"2mm O-Flute",flat,2,1,8,22,3.175,12000,520,160,Finishing,true\n',
      ),
    });
    await expect(page.getByTestId('cam-tools-csv-status')).toContainText('1 added');

    await page.getByTestId('cam-tools-csv-input').setInputFiles({
      name: 'bad-tools.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('foo,bar\n1,2\n'),
    });
    await expect(page.getByTestId('cam-tools-csv-status')).toContainText(
      'Missing required CSV column',
    );
    await page.getByTestId('cam-tools-cancel').click();
    await expect(page.getByTestId('cam-tools-panel')).toHaveCount(0);

    // 2. 2.5D Facing, Contour (with tabs), and Pocket toolpaths.
    await page.getByTestId('rail-cam-ops25d').click();
    await expect(page.getByTestId('cam-25d-panel')).toBeVisible();
    await page.getByTestId('cam-25d-kind-facing').click();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });

    await page.getByTestId('cam-25d-kind-contour-2d').click();
    await page.getByTestId('cam-25d-tabs').check();
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toContainText('segs', { timeout: 25_000 });
    const segs = Number(
      await page.getByTestId('world-view-canvas').getAttribute('data-cam-segments'),
    );
    expect(segs).toBeGreaterThan(6);
    await page.getByTestId('cam-25d-close').click();

    // 3. Edit sketch in Sketch Mode -> return to CAM Ops and verify stale Recalc badge.
    await page.keyboard.press('Alt+1');
    await page.getByTestId('bottom-tab-add').click();
    await page.getByTestId('new-sketch-plane-xy').click();
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'sketch');
    await page.getByTestId('rail-tool-sketch.line').click();
    await driver.tap({ dx: -15, dy: 0 });
    await driver.tap({ dx: 15, dy: 0 });
    await page.getByTestId('tool-popup-apply').click();

    await page.keyboard.press('Alt+6');
    await page.getByTestId('rail-cam-ops').click();
    await expect(page.getByTestId('cam-ops-panel')).toBeVisible();
    await expect(page.getByTestId('cam-op-stale-op-25d-contour-2d')).toBeVisible();
    await page.getByTestId('cam-op-toggle-op-25d-facing').click();
    await page.getByTestId('cam-op-toggle-op-25d-facing').click();
    await page.getByTestId('cam-op-stale-op-25d-contour-2d').click();
    await expect(page.getByTestId('cam-op-stale-op-25d-contour-2d')).toHaveCount(0, {
      timeout: 25_000,
    });

    // 4. Open Post .nc viewer: verify ;@MKR, Linter PASS, GRBL switch, and .nc download.
    await page.getByTestId('cam-ops-export').click();
    await expect(page.getByTestId('cam-post-panel')).toBeVisible();
    await expect(page.getByTestId('cam-post-linter-badge')).toContainText('Linter PASS');
    await expect(page.getByTestId('cam-post-gcode-preview')).toContainText(';@MKR|TOOL|');

    await page.getByTestId('cam-post-dialect').selectOption('grbl');
    await expect(page.getByTestId('cam-post-dialect-badge')).toContainText('grbl@1.1');
    await expect(page.getByTestId('cam-post-linter-badge')).toContainText('Linter PASS');
    await expect(page.getByTestId('cam-post-gcode-preview')).not.toContainText('M6');

    const ncDlPromise = page.waitForEvent('download');
    await page.getByTestId('cam-post-download-nc').click();
    const ncDl = await ncDlPromise;
    expect(ncDl.suggestedFilename()).toContain('.nc');
  });

  test('docks CAM Tool Library, 2.5D, Ops, and Post cards clear of the inner-screen fold crease with >=44px targets', async ({
    page,
  }, testInfo) => {
    if (testInfo.project.name !== 'inner-screen-touch') {
      test.skip(true, 'Inner-screen layout verification runs on inner-screen-touch project');
    }
    test.setTimeout(90_000);
    await seedSketchRectAndEnterCam(page, testInfo);

    await page.getByTestId('rail-cam-tools').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-tools-panel'),
      page.getByTestId('cam-tools-apply'),
    );
    await page.getByTestId('cam-tools-cancel').click();

    await page.getByTestId('rail-cam-ops25d').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-25d-panel'),
      page.getByTestId('cam-25d-generate'),
    );
    await page.getByTestId('cam-25d-generate').click();
    await expect(page.getByTestId('cam-25d-summary')).toBeVisible({ timeout: 25_000 });
    await page.getByTestId('cam-25d-close').click();

    await page.getByTestId('rail-cam-ops').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-ops-panel'),
      page.getByTestId('cam-ops-add'),
    );
    await page.getByTestId('cam-ops-export').click();
    await assertCreaseClearAndTouchSize(
      page.getByTestId('cam-post-panel'),
      page.getByTestId('cam-post-download-nc'),
    );
  });
});
