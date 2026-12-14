import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, gotoApp } from '../drivers';

function attachErrorCollector(page: Page): () => void {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return () => {
    expect(errors).toEqual([]);
  };
}

test.describe('C36 sketch solver Web Worker (solverWorker default ON)', () => {
  test.use({ actionTimeout: 15_000 });

  test('boots Web Worker by default, solves interactive draws and drags, and meets touch target / fold checks', async ({
    page,
  }, testInfo) => {
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    // 1. Default load -> solverWorker: true boots Vite-bundled Web Worker without any query flag.
    await gotoApp(page, '/?3da-test=1');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expect
      .poll(async () => (await harness.readHarnessState()).solver, { timeout: 25_000 })
      .toMatchObject({ ready: true, backend: 'worker' });

    if (testInfo.project.name === 'inner-screen-touch') {
      const selectBox = await page.getByTestId('rail-select').boundingBox();
      expect(selectBox).not.toBeNull();
      if (selectBox) {
        expect(selectBox.width).toBeGreaterThanOrEqual(44);
        expect(selectBox.height).toBeGreaterThanOrEqual(44);
        expect(selectBox.x).toBeGreaterThanOrEqual(376);
      }
      const rectToolBox = await page.getByTestId('rail-tool-sketch.rect').boundingBox();
      expect(rectToolBox).not.toBeNull();
      if (rectToolBox) {
        expect(rectToolBox.width).toBeGreaterThanOrEqual(44);
        expect(rectToolBox.height).toBeGreaterThanOrEqual(44);
        expect(rectToolBox.x + rectToolBox.width).toBeLessThanOrEqual(376);
      }
    }

    const driver = await createInputDriver(page, testInfo);
    await page.getByTestId('rail-tool-sketch.rect').click();
    await driver.tap({ dx: -30, dy: 30 });
    await driver.tap({ dx: 30, dy: -30 });
    await page.getByTestId('tool-popup-apply').click();

    await expect
      .poll(async () => {
        const doc = await harness.readDocument();
        const node = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : undefined;
        return node?.kind === 'sketch' ? Object.keys(node.entities).length : 0;
      })
      .toBeGreaterThanOrEqual(8);

    // Drag one corner node under the worker-backed idle node controller and confirm geometry moves.
    const docBefore = await harness.readDocument();
    const skBeforeNode = docBefore.activeSketchId
      ? docBefore.nodes[docBefore.activeSketchId]
      : undefined;
    const skBefore = skBeforeNode?.kind === 'sketch' ? skBeforeNode : undefined;
    const beforePts = skBefore
      ? Object.values(skBefore.entities).filter((e) => e.kind === 'point')
      : [];
    const targetBefore = beforePts[1];
    expect(targetBefore).toBeDefined();
    if (!targetBefore) {
      throw new Error('Expected sketch point');
    }
    const targetId = targetBefore.id;
    const origX = targetBefore.xMm;
    const origY = targetBefore.yMm;

    await page.getByTestId('rail-select').click();
    await driver.tap({ dx: 30, dy: -30 });
    await driver.drag({ dx: 30, dy: -30 }, { dx: 55, dy: -45 });

    await expect
      .poll(async () => {
        const docAfter = await harness.readDocument();
        const skAfterNode = docAfter.activeSketchId
          ? docAfter.nodes[docAfter.activeSketchId]
          : undefined;
        const ptAfter = skAfterNode?.kind === 'sketch' ? skAfterNode.entities[targetId] : undefined;
        return ptAfter?.kind === 'point' ? Math.hypot(ptAfter.xMm - origX, ptAfter.yMm - origY) : 0;
      })
      .toBeGreaterThan(1);

    assertClean();
  });

  test('allows explicit opt-out to main-thread via ?flag-solverWorker=0', async ({ page }) => {
    const assertClean = attachErrorCollector(page);
    const harness = createHarnessClient(page);

    await gotoApp(page, '/?3da-test=1&flag-solverWorker=0');
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expect
      .poll(async () => (await harness.readHarnessState()).solver)
      .toMatchObject({ ready: true, backend: 'main-thread' });

    assertClean();
  });

  test('falls back to main-thread-fallback cleanly if Worker creation fails on default load', async ({
    page,
  }) => {
    const assertClean = attachErrorCollector(page);
    await page.addInitScript(() => {
      const NativeWorker = globalThis.Worker;
      const PatchedWorker = function WorkerStub(scriptURL: string | URL, options?: WorkerOptions) {
        if (options?.name === '3da-planegcs-solver') {
          throw new Error('Simulated Worker disabled');
        }
        return new NativeWorker(scriptURL, options);
      } as unknown as typeof Worker;
      Object.defineProperty(globalThis, 'Worker', {
        value: PatchedWorker,
        configurable: true,
        writable: true,
      });
    });

    await gotoApp(page, '/?3da-test=1');
    const harness = createHarnessClient(page);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await expect
      .poll(async () => (await harness.readHarnessState()).solver)
      .toMatchObject({ ready: true, backend: 'main-thread-fallback' });

    assertClean();
  });
});
