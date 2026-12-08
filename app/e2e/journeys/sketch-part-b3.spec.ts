import { expect, test, type Page } from '@playwright/test';
import { settledCamera } from '../drivers/cameraFrames';
import {
  createHarnessClient,
  createInputDriver,
  enterNumericValue,
  gotoApp,
  type InputDriver,
} from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function drawRect(
  page: Page,
  driver: InputDriver,
  p1: { dx: number; dy: number },
  p2: { dx: number; dy: number },
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap(p1);
  await driver.tap(p2);
  await page.getByTestId('tool-popup-apply').click();
  await page.getByTestId('rail-tool-sketch.rect').click();
}

test.describe('Sketch & Part batch B3 (Schema 5, View plane, Intersect, Unlock plane Z)', () => {
  test('View plane (origin) creates a camera-aligned sketch at (0,0,0)', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const harness = createHarnessClient(page);

    await page.getByTestId('bottom-tab-add').click();
    const viewBtn = page.getByTestId('new-sketch-view-plane');
    await expect(viewBtn).toBeVisible();
    await viewBtn.click();

    await expect(page.getByTestId('new-sketch-panel')).toHaveCount(0);
    const doc = await harness.readDocument();
    const sketch = doc.activeSketchId ? doc.nodes[doc.activeSketchId] : undefined;
    expect(sketch?.kind).toBe('sketch');
    if (sketch?.kind === 'sketch') {
      const plane = doc.nodes[sketch.planeId];
      expect(plane?.kind).toBe('plane');
      if (plane?.kind === 'plane') {
        expect(plane.source).toEqual({ kind: 'camera' });
        expect(plane.originMm).toEqual({ x: 0, y: 0, z: 0 });
      }
    }
  });

  test('Extrude Intersect keeps shared volume and Undo restores', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    test.setTimeout(KERNEL_WAIT_MS + 60_000);
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, info);
    try {
      await drawRect(page, driver, { dx: -80, dy: 40 }, { dx: 40, dy: -40 });
      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await page.getByTestId('extrude-apply').click();
      await waitForKernel(page);

      const initialVol = (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0;
      expect(initialVol).toBeGreaterThan(0);

      await page.getByTestId('bottom-tab-add').click();
      await page.getByTestId('new-sketch-plane-xy').click();
      await page.getByTestId('view-cube-face-top').click();
      await settledCamera(() => harness.readHarnessState());
      await drawRect(page, driver, { dx: -20, dy: 40 }, { dx: 100, dy: -40 });

      await page.getByTestId('mode-dropdown').click();
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-op-intersect')).toBeVisible();
      await page.getByTestId('extrude-op-intersect').click();
      await page.getByTestId('extrude-apply').click();

      await expect
        .poll(
          async () => {
            const state = await harness.readHarnessState();
            const vol = state.model?.shapes[0]?.volumeMm3 ?? 0;
            return state.model?.shapes.length === 1 && vol > 0 && vol < initialVol * 0.9 ? vol : 0;
          },
          { timeout: 60_000 },
        )
        .toBeGreaterThan(0);

      await page.getByTestId('rail-undo').click();
      await expect
        .poll(async () => (await harness.readHarnessState()).model?.shapes[0]?.volumeMm3 ?? 0, {
          timeout: 60_000,
        })
        .toBeCloseTo(initialVol, 1);
    } finally {
      await driver.dispose();
    }
  });

  test('Whole-sketch Move Unlock plane (Z) unlocks Z and converts to free plane on Apply', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop-mouse', 'Desktop mouse flow');
    await gotoApp(page);
    const harness = createHarnessClient(page);
    const driver = await createInputDriver(page, info);
    try {
      await drawRect(page, driver, { dx: 0, dy: 0 }, { dx: 80, dy: -60 });
      await driver.tap({ dx: -200, dy: 150 });
      await page.keyboard.press('g');
      await expect(page.getByTestId('move-panel')).toBeVisible();
      await expect(page.getByTestId('status-pill')).toContainText('in the sketch plane');

      await page.getByTestId('move-unlock-plane').click();
      await expect(page.getByTestId('status-pill')).toContainText('unlocked 3D plane');

      await page.getByTestId('move-z').click();
      await expect(page.getByTestId('move-z-input')).toBeFocused();
      await enterNumericValue(page, 'mouse', '15', 'apply');
      await expect(page.getByTestId('move-panel')).toHaveCount(0);

      const after = await harness.readDocument();
      const sketch = after.activeSketchId ? after.nodes[after.activeSketchId] : undefined;
      expect(sketch?.kind).toBe('sketch');
      if (sketch?.kind === 'sketch') {
        const plane = after.nodes[sketch.planeId];
        expect(plane?.kind).toBe('plane');
        if (plane?.kind === 'plane') {
          expect(plane.source).toEqual({ kind: 'free' });
          expect(plane.originMm.z).toBeCloseTo(15, 4);
        }
      }

      await page.getByTestId('rail-undo').click();
      const undone = await harness.readDocument();
      const skUndone = undone.activeSketchId ? undone.nodes[undone.activeSketchId] : undefined;
      if (skUndone?.kind === 'sketch') {
        const planeUndone = undone.nodes[skUndone.planeId];
        if (planeUndone?.kind === 'plane') {
          expect(planeUndone.originMm.z).toBeCloseTo(0, 4);
        }
      }
    } finally {
      await driver.dispose();
    }
  });
});
