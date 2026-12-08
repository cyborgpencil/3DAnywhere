import { expect, test } from '@playwright/test';
import { gotoApp, createHarnessClient, createInputDriver } from '../drivers';
import { resolveCanvasPoint } from '../drivers/types';

test.describe('Inner-screen long-press context menu', () => {
  test('opens above the press point within its fold half, hides shortcuts, and respects cancel/tool rules', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop-mouse', 'Touch and pen long-press only');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    await gotoApp(page);
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      if (!driver.longPress || !driver.pressMoveHold) {
        throw new Error(`Driver ${driver.kind} missing longPress/pressMoveHold helpers`);
      }

      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.deactivateTool('discard');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Sketch 1 · Select');

      // 1. Long-press empty canvas on the left half -> menu opens above press point, fully left of crease x=376.
      const pressOffset = { dx: -140, dy: 120 };
      const pressPoint = await resolveCanvasPoint(page, pressOffset);
      await driver.longPress(pressOffset, 520);

      const menu = page.getByTestId('canvas-context-menu');
      await expect(menu).toBeVisible();
      await expect(menu).toHaveAttribute('data-coarse', 'true');

      const menuBox = await menu.boundingBox();
      if (!menuBox) throw new Error('Missing canvas-context-menu bounding box');
      expect(menuBox.x).toBeGreaterThanOrEqual(86);
      expect(menuBox.x + menuBox.width).toBeLessThan(376);
      expect(menuBox.y + menuBox.height).toBeLessThan(pressPoint.y);

      const items = menu.getByRole('menuitem');
      const count = await items.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i += 1) {
        const itemBox = await items.nth(i).boundingBox();
        expect(itemBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      await expect(page.getByTestId('canvas-ctx-undo')).toHaveText('Undo');
      await expect(page.getByTestId('canvas-ctx-fit-all')).toHaveText('Fit all');

      await page.screenshot({ path: testInfo.outputPath('long-press-menu.png') });

      await page.getByTestId('canvas-ctx-fit-all').click();
      await expect(menu).toHaveCount(0);

      // 2. Short press (< 450 ms) opens nothing.
      await driver.longPress(pressOffset, 150);
      await expect(menu).toHaveCount(0);

      // 3. Press that moves 20 px before 450 ms opens nothing.
      await driver.pressMoveHold(pressOffset, { dx: pressOffset.dx + 20, dy: pressOffset.dy }, 520);
      await expect(menu).toHaveCount(0);

      // 4. With a drawing tool active (Rectangle), long-press opens no menu.
      await page.getByTestId('rail-tool-sketch.rect').click();
      await expect(page.getByTestId('tool-popup')).toBeVisible();
      await driver.longPress({ dx: 140, dy: 120 }, 520);
      await expect(menu).toHaveCount(0);

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await driver.dispose();
    }
  });
});
