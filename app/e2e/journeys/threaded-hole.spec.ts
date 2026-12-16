import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, type HarnessClient } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function createExtrudedRectBlock(page: Page, testInfo: TestInfo): Promise<void> {
  const driver = await createInputDriver(page, testInfo);
  await page.getByTestId('rail-tool-sketch.rect').click();
  await driver.tap({ dx: -80, dy: 60 });
  await driver.tap({ dx: 80, dy: -60 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function createExtrudedCylinderBoss(page: Page, testInfo: TestInfo): Promise<void> {
  const driver = await createInputDriver(page, testInfo);
  await page.getByTestId('rail-tool-sketch.circle').click();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 40, dy: 0 });
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('mode-dropdown').click();
  await page.getByTestId('mode-part').click();
  await page.getByTestId('rail-part-extrude').click();
  await waitForKernel(page);
  await expect(page.getByTestId('extrude-apply')).toBeEnabled();
  await page.getByTestId('extrude-apply').click();
  await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
}

async function waitForBodyCount(harness: HarnessClient, count: number): Promise<void> {
  await expect
    .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? 0, {
      timeout: 60_000,
    })
    .toBeGreaterThanOrEqual(count);
}

async function clickCanvasOffset(page: Page, dx: number, dy: number): Promise<void> {
  const box = await page.getByTestId('world-view-canvas').boundingBox();
  if (!box) throw new Error('world-view-canvas missing boundingBox');
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
}

async function dismissRecoveryIfVisible(page: Page): Promise<void> {
  const discard = page.getByTestId('recovery-prompt-discard');
  if (await discard.isVisible().catch(() => false)) {
    await discard.click();
  }
}

async function runDesktopThreadedHoleFlow(page: Page, testInfo: TestInfo): Promise<void> {
  await gotoApp(page, '/?3da-test=1&flag-paramThreadsPlus=1');
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await dismissRecoveryIfVisible(page);
  await harness.startKernel();
  await createExtrudedRectBlock(page, testInfo);
  await waitForBodyCount(harness, 1);

  await page.getByTestId('rail-part-hole').click();
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  await expect(page.getByTestId('hole-type-threaded')).toBeVisible();
  await expect(page.getByTestId('hole-type-external-thread')).toBeVisible();

  await page.getByTestId('hole-type-threaded').click();
  await clickCanvasOffset(page, 0, -25);
  await expect(page.getByTestId('hole-thread-section')).toBeVisible();
  await page.getByTestId('hole-thread-fit').selectOption('loose');
  await expect(page.getByTestId('hole-thread-summary')).toContainText('Loose');
  await expect(page.getByTestId('hole-apply')).toBeEnabled();
  await page.getByTestId('hole-apply').click();
  await expect(page.getByTestId('hole-panel')).toHaveCount(0);
  await waitForBodyCount(harness, 1);

  const doc = await harness.readDocument();
  const comp = doc.nodes[doc.activeComponentId];
  const holeId = comp?.kind === 'component' ? comp.features[1]?.id : undefined;
  if (!holeId) throw new Error('missing Hole feature id');
  await page
    .getByTestId('rail-features')
    .click()
    .catch(() => undefined);
  await page.getByTestId(`timeline-item-${holeId}`).dblclick();
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  await expect(page.getByTestId('hole-thread-fit')).toHaveValue('loose');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hole-panel')).toHaveCount(0);
}

async function runDesktopExternalThreadBossFlow(page: Page, testInfo: TestInfo): Promise<void> {
  await gotoApp(page, '/?3da-test=1&flag-paramThreadsPlus=1');
  const harness = createHarnessClient(page);
  await harness.reset({ deterministicIds: true, withActiveSketch: true });
  await dismissRecoveryIfVisible(page);
  await harness.startKernel();
  await createExtrudedCylinderBoss(page, testInfo);
  await waitForBodyCount(harness, 1);

  await dismissRecoveryIfVisible(page);
  await page.getByTestId('view-cube-face-front').click();
  await page.getByTestId('rail-part-hole').click();
  await expect(page.getByTestId('hole-panel')).toBeVisible();
  await page.getByTestId('hole-type-external-thread').click();
  await clickCanvasOffset(page, 0, -20);
  await expect(page.getByTestId('hole-cylinder-info')).toBeVisible();
  await expect(page.getByTestId('hole-apply')).toBeEnabled();
  await page.getByTestId('hole-apply').click();
  await expect(page.getByTestId('hole-panel')).toHaveCount(0);
  await waitForBodyCount(harness, 1);
}

test.describe('Threaded hole and external thread boss', () => {
  test('hides Threaded and Ext. Thread options when paramThreadsPlus is OFF by default', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only check.');
    test.setTimeout(300_000);
    await gotoApp(page, '/?3da-test=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await createExtrudedRectBlock(page, testInfo);
    await page.getByTestId('rail-part-hole').click();
    await expect(page.getByTestId('hole-panel')).toBeVisible();
    await expect(page.getByTestId('hole-type-simple')).toBeVisible();
    await expect(page.getByTestId('hole-type-threaded')).toHaveCount(0);
    await expect(page.getByTestId('hole-type-external-thread')).toHaveCount(0);
  });

  test('cuts threaded hole with timeline edit and threads a cylindrical boss externally on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop-mouse only check.');
    test.setTimeout(180_000);
    await runDesktopThreadedHoleFlow(page, testInfo);
    await runDesktopExternalThreadBossFlow(page, testInfo);
  });

  test('renders crease-safe threaded Hole panel and >= 44 px targets on inner screen', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'inner-screen-touch', 'Inner-screen-touch only check.');
    test.setTimeout(360_000);
    await gotoApp(page, '/?3da-test=1&flag-paramThreadsPlus=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await harness.startKernel();
    await createExtrudedRectBlock(page, testInfo);

    await page.getByTestId('rail-part-hole').tap();
    const panel = page.getByTestId('hole-panel');
    await expect(panel).toBeVisible();
    await page.getByTestId('hole-type-threaded').tap();
    await expect(page.getByTestId('hole-thread-section')).toBeVisible();

    const panelBox = await panel.boundingBox();
    if (!panelBox) throw new Error('hole-panel missing boundingBox');
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(376);

    const threadedBtnBox = await page.getByTestId('hole-type-threaded').boundingBox();
    const fitBox = await page.getByTestId('hole-thread-fit').boundingBox();
    expect(threadedBtnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(fitBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
