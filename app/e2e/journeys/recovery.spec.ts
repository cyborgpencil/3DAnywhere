import { expect, test } from '@playwright/test';
import { DUMMY_POINT_TOOL_ID, getSketchNode } from '@3da/core';
import { createHarnessClient, createInputDriver } from '../drivers';

test.describe('Launch recovery prompt (Restore / Discard)', () => {
  test('prompts on launch when an interrupted snapshot is newer than the acknowledged save and supports Restore and Discard', async ({
    page,
  }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });

    await page.goto('/');
    await expect(page.getByTestId('app-canvas')).toBeVisible();

    const harness = createHarnessClient(page);
    await expect.poll(async () => (await harness.readHarnessState()).launch.status).toBe('ready');

    let driver = await createInputDriver(page, testInfo);
    try {
      // Seed an acknowledged 1-point project in real OPFS + IndexedDB.
      await harness.reset({ deterministicIds: true, withActiveSketch: true });
      await harness.activateTool(DUMMY_POINT_TOOL_ID);
      await driver.tap({ dx: 40, dy: -40 });
      await harness.applyTool();
      await harness.saveAcknowledged();

      // Draw a 2nd point and trigger an interrupted visibility-hidden snapshot.
      await driver.tap({ dx: -60, dy: 40 });
      await harness.applyTool();
      await harness.flushSnapshot('visibility-hidden');
    } finally {
      await driver.dispose();
    }

    // Relaunch: should open the acknowledged project and ask Restore / Discard.
    await page.reload();
    await expect(page.getByTestId('recovery-prompt')).toBeVisible();
    await expect
      .poll(async () => (await harness.readHarnessState()).launch.status)
      .toBe('recovery-needed');

    const viewport = page.viewportSize();
    if (viewport && viewport.width <= 800) {
      const box = await page.getByTestId('recovery-prompt').boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.x + box.width).toBeLessThan(376);
      }
    }

    const beforeRestoreDoc = await harness.readDocument();
    const beforeSketch = getSketchNode(beforeRestoreDoc, beforeRestoreDoc.activeSketchId ?? '');
    expect(Object.keys(beforeSketch?.entities ?? {})).toHaveLength(1);

    // Restore applies the newer 2-point snapshot.
    await page.getByTestId('recovery-prompt-restore').click();
    await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);
    const restoredDoc = await harness.readDocument();
    const restoredSketch = getSketchNode(restoredDoc, restoredDoc.activeSketchId ?? '');
    expect(Object.keys(restoredSketch?.entities ?? {})).toHaveLength(2);

    // Reloading again opens the restored project cleanly with no recovery prompt.
    await page.reload();
    await expect.poll(async () => (await harness.readHarnessState()).launch.status).toBe('ready');
    await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);

    // Now add a 3rd point, flush a newer snapshot, reload, and test Discard.
    driver = await createInputDriver(page, testInfo);
    try {
      await harness.activateTool(DUMMY_POINT_TOOL_ID);
      await driver.tap({ dx: 80, dy: 40 });
      await harness.applyTool();
      await harness.flushSnapshot('visibility-hidden');
    } finally {
      await driver.dispose();
    }

    await page.reload();
    await expect(page.getByTestId('recovery-prompt')).toBeVisible();
    await page.getByTestId('recovery-prompt-discard').click();
    await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);

    const discardedDoc = await harness.readDocument();
    const discardedSketch = getSketchNode(discardedDoc, discardedDoc.activeSketchId ?? '');
    expect(Object.keys(discardedSketch?.entities ?? {})).toHaveLength(2);

    expect(pageErrors).toEqual([]);
  });
});
