import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('sketch dimension visibility and follow', () => {
  test('dims stay visible while editing, hide after finish unless toggled, and follow the camera', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.waitForSolverReady();
      await harness.reset({ deterministicIds: true, withActiveSketch: true });

      await page.getByTestId('rail-tool-sketch.rect').click();
      await driver.tap({ dx: 0, dy: 0 });
      await driver.tap({ dx: 160, dy: -100 });
      await page.getByTestId('tool-popup-apply').click();

      await page.getByTestId('rail-tool-dimensions.dimension').click();
      await driver.tap({ dx: 80, dy: 0 });
      await page.getByTestId('tool-popup-apply').click();
      await page.getByTestId('rail-tool-dimensions.dimension').click();

      const labels = page.locator(
        '[data-testid^="dim-label-"]:not([data-testid*="-val-"]):not([data-testid*="-lock-"])',
      );
      await expect(labels).not.toHaveCount(0);
      const label = labels.first();
      const before = await label.boundingBox();
      if (!before) {
        throw new Error('dimension label had no box');
      }

      await driver.viewOrbit({ dx: 0, dy: 60 }, { dx: 140, dy: 50 }, 12);
      await expect(page.getByTestId('mode-menu-button')).toContainText('3D VIEW');
      await expect(labels).not.toHaveCount(0);
      const afterOrbit = await label.boundingBox();
      if (!afterOrbit) {
        throw new Error('dimension label disappeared while still editing');
      }
      const moved = Math.abs(afterOrbit.x - before.x) > 2 || Math.abs(afterOrbit.y - before.y) > 2;
      expect(moved).toBe(true);

      await page.getByTestId('rail-finish-sketch').click();
      await expect(labels).toHaveCount(0);

      await page.getByTestId('top-rail-sketch-dimensions').click();
      await expect(labels).not.toHaveCount(0);

      await page.getByTestId('top-rail-sketch-dimensions').click();
      await expect(labels).toHaveCount(0);

      await page.getByTestId('rail-more').click();
      const moreItem = page.getByTestId('more-show-sketch-dimensions');
      await expect(moreItem).toBeVisible();
      await expect(moreItem).toContainText('Off');
      await moreItem.click();
      await expect(labels).not.toHaveCount(0);
      if (!(await page.getByTestId('more-menu').isVisible())) {
        await page.getByTestId('rail-more').click();
      }
      await expect(page.getByTestId('more-show-sketch-dimensions')).toContainText('On');
    } finally {
      await driver.dispose();
    }
  });
});
