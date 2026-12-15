import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { env } from 'node:process';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp, resolveAppEntryPath } from '../drivers';

const KERNEL_WAIT_MS = 180_000;

function entryUrlWith(params: string): string {
  const base = resolveAppEntryPath();
  const url = new URL(base, 'http://127.0.0.1');
  if (!url.searchParams.has('3da-test')) {
    url.searchParams.set('3da-test', '1');
  }
  const extra = new URLSearchParams(params);
  for (const [key, value] of extra.entries()) {
    url.searchParams.set(key, value);
  }
  return `${url.pathname}${url.search}`;
}

async function seedExtrudedBox(page: Page, testInfo: TestInfo): Promise<void> {
  const driver = await createInputDriver(page, testInfo);
  try {
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -55, dy: 40 });
    await driver.tap({ dx: 55, dy: -40 });
    await page.getByTestId('tool-popup-apply').click();
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });
    await page.getByTestId('rail-part-extrude').click();
    await expect(page.getByTestId('extrude-apply')).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId('extrude-apply').click();
    await expect(page.getByTestId('extrude-panel')).toHaveCount(0, { timeout: 60_000 });
  } finally {
    await driver.dispose();
  }
}

async function captureComparisonShot(page: Page, name: string): Promise<void> {
  const shotDir = env.SUPERVISOR_SHOT_DIR;
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: join(shotDir, name) });
}

test.describe('P2-A Kernel Supervisor', () => {
  test.use({ actionTimeout: 15_000 });

  test('respawns crashed OCCT worker by default, replays solid, shows crease-safe notice, and recycles on heap threshold', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & inner touch.');
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const harness = createHarnessClient(page);
    await gotoApp(page, entryUrlWith(''));
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await seedExtrudedBox(page, testInfo);

    const beforeSnap = await harness.readHarnessState();
    const initialVol = beforeSnap.model?.shapes[0]?.volumeMm3 ?? 0;
    expect(beforeSnap.model?.shapes).toHaveLength(1);
    expect(initialVol).toBeGreaterThan(100);

    const supBefore = await harness.readKernelSupervisorState();
    expect(supBefore?.enabled).toBe(true);
    expect(supBefore?.generation).toBe(1);
    expect(supBefore?.wasmHeapBytes ?? 0).toBeGreaterThan(0);

    // 1. Crash the running OCCT worker and confirm automatic respawn + solid replay.
    await harness.simulateKernelCrash('crash');

    const notice = page.getByTestId('kernel-restart-notice');
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await expect(notice).toHaveAttribute('data-reason', 'crash');
    await expect(page.getByTestId('kernel-restart-detail')).toHaveText('Model restored');

    const dismissBtn = page.getByTestId('kernel-restart-dismiss');
    const dismissBox = await dismissBtn.boundingBox();
    expect(dismissBox).not.toBeNull();
    if (!dismissBox) {
      throw new Error('Expected dismiss button bounding box');
    }
    if (testInfo.project.name === 'inner-screen-touch') {
      const noticeBox = await notice.boundingBox();
      expect(noticeBox).not.toBeNull();
      if (!noticeBox) {
        throw new Error('Expected kernel restart notice bounding box');
      }
      expect(noticeBox.x).toBeGreaterThanOrEqual(72);
      expect(noticeBox.x + noticeBox.width).toBeLessThanOrEqual(376);
      expect(dismissBox.width).toBeGreaterThanOrEqual(44);
      expect(dismissBox.height).toBeGreaterThanOrEqual(44);
      await captureComparisonShot(page, 'app-02-inner.png');
    } else {
      expect(dismissBox.width).toBeGreaterThanOrEqual(24);
      expect(dismissBox.height).toBeGreaterThanOrEqual(24);
      await captureComparisonShot(page, 'app-01-desktop.png');
    }

    await expect
      .poll(async () => (await harness.readKernelSupervisorState())?.generation ?? 0, {
        timeout: 20_000,
      })
      .toBeGreaterThanOrEqual(2);
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
        timeout: 30_000,
      })
      .toBeCloseTo(initialVol, 1);

    await dismissBtn.click();
    await expect(notice).toHaveCount(0);

    // 2. Heap-threshold recycle between jobs on desktop (skip redundant inner run if needed; runs fast).
    await harness.setKernelHeapThreshold(1024);
    await harness.undo();
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes.length ?? -1, {
        timeout: 30_000,
      })
      .toBe(0);
    await harness.redo();
    await expect
      .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
        timeout: 30_000,
      })
      .toBeCloseTo(initialVol, 1);

    await expect
      .poll(async () => (await harness.readKernelSupervisorState())?.recycleCount ?? 0, {
        timeout: 20_000,
      })
      .toBeGreaterThanOrEqual(1);
    await expect(notice).toBeVisible({ timeout: 10_000 });
    await expect(notice).toHaveAttribute('data-reason', 'heap-recycle');
    await expect(page.getByTestId('kernel-restart-detail')).toHaveText('Memory refreshed');

    // Verify no infinite recycle loop occurs after replay.
    const stableGen = (await harness.readKernelSupervisorState())?.generation ?? 0;
    await page.waitForTimeout(400);
    expect((await harness.readKernelSupervisorState())?.generation).toBe(stableGen);
    expect(consoleErrors).toEqual([]);
  });

  test('allows explicit opt-out via ?flag-kernelSupervisor=0 on desktop', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Desktop opt-out check.');
    const harness = createHarnessClient(page);
    await gotoApp(page, entryUrlWith('flag-kernelSupervisor=0'));
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
      timeout: KERNEL_WAIT_MS,
    });

    const before = await harness.readKernelSupervisorState();
    expect(before?.enabled).toBe(false);
    expect(before?.generation).toBe(1);

    await harness.simulateKernelCrash('crash');
    await page.waitForTimeout(300);
    const after = await harness.readKernelSupervisorState();
    expect(after?.generation).toBe(1);
    expect(after?.restartCount).toBe(0);
    await expect(page.getByTestId('kernel-restart-notice')).toHaveCount(0);
  });
});
