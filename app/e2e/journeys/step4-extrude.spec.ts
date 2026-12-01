import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, createInputDriver, setExtrudeDepth } from '../drivers';

const KERNEL_WAIT_MS = 480_000;

async function waitForKernel(page: Page): Promise<void> {
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-kernel-status', 'ready', {
    timeout: KERNEL_WAIT_MS,
  });
}

async function drawAppliedRectangle(
  page: Page,
  driver: Awaited<ReturnType<typeof createInputDriver>>,
): Promise<void> {
  await page.getByTestId('rail-tool-sketch.rect').click();
  await expect(page.getByTestId('tool-popup')).toBeVisible();
  await driver.tap({ dx: 0, dy: 0 });
  await driver.tap({ dx: 120, dy: -80 });
  await page.getByTestId('tool-popup-apply').click();
}

test.describe('step 4 extrude and timeline journey', () => {
  test('extrudes a rectangle, updates the solid, then rollback and suppress work', async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);
    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.startKernel();
      await drawAppliedRectangle(page, driver);
      await page.getByTestId('mode-part').click();
      await page.getByTestId('rail-part-extrude').click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await waitForKernel(page);
      await expect(page.getByTestId('status-pill')).toHaveAttribute('data-mode', 'part');
      await expect(page.getByTestId('rail-select')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('rail-part-extrude')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('status-pill')).toHaveText('Untitled · Part 1 · Extrude', {
        timeout: 5000,
      });
      await expect(page.getByTestId('world-view-canvas')).toBeVisible();
      await expect(page.getByTestId('extrude-distance')).toContainText('10.00');
      await expect(page.getByTestId('extrude-result')).toHaveCount(0);
      await expect(page.getByTestId('extrude-direction-flip')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await page.getByTestId('extrude-direction-flip').click();
      await expect(page.getByTestId('extrude-direction-flip')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await page.getByTestId('extrude-direction-flip').click();
      await expect(page.getByTestId('extrude-direction-flip')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByTestId('extrude-apply')).toBeEnabled();

      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('status-pill')).toContainText('Extrude applied');
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);

      const afterApply = await harness.readDocument();
      const component = afterApply.nodes[afterApply.activeComponentId];
      expect(component?.kind).toBe('component');
      const features = component?.kind === 'component' ? component.features : [];
      expect(features.length).toBe(1);
      expect(features[0]?.kind).toBe('extrude');
      expect(features[0]?.distanceMm).toBe(10);
      const featureId = features[0]?.id ?? '';
      expect(featureId).not.toBe('');

      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('features-panel')).toBeVisible();
      await expect(page.getByTestId('timeline-strip')).toBeVisible();

      await page.getByTestId(`timeline-edit-${featureId}`).click();
      await expect(page.getByTestId('extrude-panel')).toBeVisible();
      await setExtrudeDepth(page, 20);
      await page.getByTestId('extrude-apply').click();
      await expect(page.getByTestId('extrude-panel')).toHaveCount(0);
      const afterEdit = await harness.readDocument();
      const edited = afterEdit.nodes[afterEdit.activeComponentId];
      const editedFeatures = edited?.kind === 'component' ? edited.features : [];
      expect(editedFeatures[0]?.distanceMm).toBe(20);

      await page.getByTestId('rail-features').click();
      await expect(page.getByTestId('timeline-strip')).toBeVisible();
      await page.getByTestId(`timeline-rollback-${featureId}`).click();
      const afterRollback = await harness.readDocument();
      const rolled = afterRollback.nodes[afterRollback.activeComponentId];
      expect(rolled?.kind === 'component' ? rolled.rollback : null).toEqual({
        mode: 'after',
        featureId,
      });
      await page.getByTestId('timeline-rollback-end').click();

      await page.getByTestId(`timeline-suppress-${featureId}`).click();
      const afterSuppress = await harness.readDocument();
      const suppressed = afterSuppress.nodes[afterSuppress.activeComponentId];
      const suppressedFeatures = suppressed?.kind === 'component' ? suppressed.features : [];
      expect(suppressedFeatures[0]?.suppressed).toBe(true);
    } finally {
      await driver.dispose();
    }
  });
});
