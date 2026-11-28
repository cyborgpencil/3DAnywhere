import { expect, test } from '@playwright/test';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('sketch.circle input parity journey', () => {
  test.fixme('matches document across mouse, touch, and pen', async ({ page }, testInfo) => {
    await page.goto('/');
    const driver = await createInputDriver(page, testInfo);
    const harness = createHarnessClient(page);

    try {
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.activateTool('sketch.circle');
      await driver.tap({ dx: 40, dy: -40 });
      await harness.applyTool();
      const doc = await harness.readDocument();
      expect(doc.activeSketchId).not.toBeNull();
    } finally {
      await driver.dispose();
    }
  });
});
