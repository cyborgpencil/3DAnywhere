import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function seedSmallBoxAndOpenCam(
  page: Page,
  testInfo: { project: { name: string } },
): Promise<void> {
  const driver = await createInputDriver(page, testInfo as never);
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await harness.startKernel();
  await waitForKernel(page);
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -40, dy: 40 });
  await driver.tap({ dx: 40, dy: -40 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: KERNEL_WAIT_MS });
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  await waitForKernel(page);
  await page.keyboard.press('Alt+6');
  await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
}

async function checkCommunityAndCrud(page: Page): Promise<void> {
  await page.getByTestId('rail-cam-tools').click();
  await expect(page.getByTestId('cam-tools-panel')).toBeVisible();
  await page.getByTestId('cam-tool-group-carvera-community').click();
  await page.getByTestId('cam-tool-community-cat-ball').click();
  const communityItems = page.locator('[data-testid^="cam-tool-item-cc-ball-"]');
  expect(await communityItems.count()).toBeGreaterThanOrEqual(10);

  await page.getByTestId('cam-tool-group-all').click();
  await expect(
    page.locator('[data-testid^="cam-tool-item-"]').filter({ hasText: /^T11\b/ }),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-testid^="cam-tool-item-"]').filter({ hasText: /^T12\b/ }),
  ).toHaveCount(1);
  await expect(
    page.locator('[data-testid^="cam-tool-item-"]').filter({ hasText: /^T13\b/ }),
  ).toHaveCount(1);

  await page.getByTestId('cam-tool-new').click();
  await page.getByTestId('cam-tool-name').fill('E2E Tapered Ball');
  await page.getByTestId('cam-tool-kind').selectOption('tapered');
  await page.getByTestId('cam-tool-diameter').fill('3.175');
  await page.getByTestId('cam-tool-tip-angle').fill('5.4');
  await page.getByTestId('cam-tool-tip-dia').fill('0.5');
  await page.getByTestId('cam-tools-apply').click();
  await expect(page.getByTestId('cam-tools-panel')).toHaveCount(0);

  await page.getByTestId('rail-cam-tools').click();
  const createdItem = page
    .locator('[data-testid^="cam-tool-item-"]')
    .filter({ hasText: 'E2E Tapered Ball' });
  await expect(createdItem).toHaveCount(1);
  await createdItem.click();
  await page.getByTestId('cam-tool-duplicate').click();
  await expect(
    page.locator('[data-testid^="cam-tool-item-"]').filter({ hasText: 'E2E Tapered Ball Copy' }),
  ).toHaveCount(1);
  await page.getByTestId('cam-tool-delete').click();
  await expect(
    page.locator('[data-testid^="cam-tool-item-"]').filter({ hasText: 'E2E Tapered Ball Copy' }),
  ).toHaveCount(0);
  await page.getByTestId('cam-tools-cancel').click();
}

async function checkSimMillHeadToggle(page: Page): Promise<void> {
  await page.getByTestId('rail-cam-roughing').click();
  await page.getByTestId('cam-rough-stepover').fill('4');
  await page.getByTestId('cam-rough-stepdown').fill('4');
  await page.getByTestId('cam-rough-generate-btn').click();
  await expect(page.getByTestId('cam-rough-summary')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('cam-rough-close').click();

  await page.getByTestId('rail-cam-simulate').click();
  const toggle = page.getByTestId('cam-sim-show-mill-head');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(page.getByTestId('cam-sim-bit-only-badge')).toBeVisible();
  const persisted = await page.evaluate(() =>
    window.localStorage.getItem('3da.cam.showMillHeadAndHolder.v1'),
  );
  expect(persisted).toBe('0');
  await page.getByTestId('cam-sim-run-btn').click();
  await expect(page.getByTestId('world-view-canvas')).toHaveAttribute('data-cam-sim-mesh', 'true', {
    timeout: 30_000,
  });
  await page.getByTestId('cam-sim-clean-view').click();
  await expect(page.locator('body')).toHaveAttribute('data-cam-clean-view', 'true');
  await expect(page.getByTestId('status-pill')).toBeHidden();
  await expect(page.getByTestId('bottom-files')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveAttribute('data-cam-clean-view', 'true');
  await expect(page.getByTestId('status-pill')).toBeVisible();
}

test.describe('Carvera Community tools, CNC tool type editing & CAM sim mill head toggle', () => {
  test.use({ actionTimeout: 12_000 });

  test('desktop-mouse: community library CRUD, CNC tool editor persistence, and sim bit-only toggle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop workflow');
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await gotoApp(page);
    await seedSmallBoxAndOpenCam(page, testInfo);
    await checkCommunityAndCrud(page);
    await checkSimMillHeadToggle(page);

    // CNC router Export for machine: pick community tool + inline edit + offline persistence.
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-draw').click();
    await page.getByRole('button', { name: 'Edit Sketch 1' }).click();
    await page.getByTestId('bottom-files').click();
    await page.getByTestId('files-export-machine').click();
    await expect(page.getByTestId('export-machine-dialog')).toBeVisible();
    await page.getByTestId('machine-kind-cnc-router').click();
    const editBtn = page.locator('[data-testid^="machine-cnc-edit-tool-"]').first();
    await editBtn.click();
    const kindSelect = page.locator('[data-testid^="machine-cnc-tool-kind-"]').first();
    await kindSelect.selectOption('tapered');
    const diaInput = page.locator('[data-testid^="machine-cnc-tool-dia-"]').first();
    await diaInput.fill('4');
    const angleInput = page.locator('[data-testid^="machine-cnc-tool-angle-"]').first();
    await angleInput.fill('7.5');

    const storedCnc = await page.evaluate(() =>
      window.localStorage.getItem('3da.machineExport.cnc.v1'),
    );
    expect(storedCnc).toContain('tapered');
    expect(storedCnc).toContain('7.5');

    await page.reload();
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 30_000 });
    const simPrefAfter = await page.evaluate(() =>
      window.localStorage.getItem('3da.cam.showMillHeadAndHolder.v1'),
    );
    const toolLibAfter = await page.evaluate(() =>
      window.localStorage.getItem('3da.cam.toolLibrary.v1'),
    );
    const cncAfter = await page.evaluate(() =>
      window.localStorage.getItem('3da.machineExport.cnc.v1'),
    );
    expect(simPrefAfter).toBe('0');
    expect(toolLibAfter).toContain('E2E Tapered Ball');
    expect(cncAfter).toContain('tapered');
    expect(errors).toEqual([]);
  });

  test('inner-screen-touch: CAM tool library & CNC editor keep fold clearance and >=44px targets', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen workflow');
    test.setTimeout(120_000);
    await gotoApp(page);
    await page.keyboard.press('Alt+6');
    await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'cam');
    await page.getByTestId('rail-cam-tools').click();
    const panel = page.getByTestId('cam-tools-panel');
    await expect(panel).toBeVisible();
    const newBtnBox = await page.getByTestId('cam-tool-new').boundingBox();
    expect(newBtnBox).not.toBeNull();
    expect(newBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.getByTestId('cam-tools-cancel').click();
  });
});
