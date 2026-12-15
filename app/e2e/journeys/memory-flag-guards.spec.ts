import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath } from '../drivers';

function withQueryParam(basePath: string, key: string, value: string): string {
  const sep = basePath.includes('?') ? '&' : '?';
  return `${basePath}${sep}${key}=${value}`;
}

test.describe('P1-F memory and feature-flag guards', () => {
  test.use({ actionTimeout: 15_000 });

  test('caps undo history at 200 entries with flat memory and freezes feature flags by default', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Store guard check is viewport-agnostic');
    const harness = createHarnessClient(page);

    const base = resolveAppEntryPath();
    const url = base.includes('3da-test=') ? base : withQueryParam(base, '3da-test', '1');
    await gotoApp(page, url);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.evaluate(() => {
      for (let i = 1; i <= 240; i += 1) {
        window.dispatchEvent(
          new CustomEvent('3da:test-command', {
            detail: { type: 'setDisplayUnit', unit: i % 2 === 1 ? 'in' : 'mm' },
          }),
        );
      }
    });

    await expect(async () => {
      const snap = await harness.readHarnessState();
      expect(snap.history?.undoDepth).toBe(200);
    }).toPass({ timeout: 10_000 });

    const snap240 = await harness.readHarnessState();
    expect(snap240.flagsFrozen).toBe(true);
    const bytesAt240 = snap240.history?.undoBytes ?? 0;
    expect(bytesAt240).toBeGreaterThan(0);
    expect(bytesAt240).toBeLessThanOrEqual(8 * 1024 * 1024);

    // 100 more commands keep undoDepth at 200 and undoBytes flat.
    await page.evaluate(() => {
      for (let i = 241; i <= 340; i += 1) {
        window.dispatchEvent(
          new CustomEvent('3da:test-command', {
            detail: { type: 'setDisplayUnit', unit: i % 2 === 1 ? 'in' : 'mm' },
          }),
        );
      }
    });

    await expect(async () => {
      const doc = await harness.readDocument();
      expect(doc.units.displayUnit).toBe('mm');
    }).toPass({ timeout: 10_000 });

    const snap340 = await harness.readHarnessState();
    expect(snap340.history?.undoDepth).toBe(200);
    expect(snap340.history?.undoBytes).toBe(bytesAt240);

    // Undo and redo still work normally after trimming.
    await harness.undo();
    const afterUndo = await harness.readHarnessState();
    expect(afterUndo.history?.undoDepth).toBe(199);
    expect((await harness.readDocument()).units.displayUnit).toBe('in');

    await harness.redo();
    const afterRedo = await harness.readHarnessState();
    expect(afterRedo.history?.undoDepth).toBe(200);
    expect((await harness.readDocument()).units.displayUnit).toBe('mm');
  });

  test('allows disabling the default undo cap via ?flag-memoryFlagGuards=0 opt-out', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Store guard check is viewport-agnostic');
    const harness = createHarnessClient(page);

    const base = resolveAppEntryPath();
    const url = withQueryParam(
      base.includes('3da-test=') ? base : withQueryParam(base, '3da-test', '1'),
      'flag-memoryFlagGuards',
      '0',
    );
    await gotoApp(page, url);
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    await page.evaluate(() => {
      for (let i = 1; i <= 220; i += 1) {
        window.dispatchEvent(
          new CustomEvent('3da:test-command', {
            detail: { type: 'setDisplayUnit', unit: i % 2 === 1 ? 'in' : 'mm' },
          }),
        );
      }
    });

    await expect(async () => {
      const snap = await harness.readHarnessState();
      expect(snap.history?.undoDepth).toBe(220);
    }).toPass({ timeout: 10_000 });
  });
});
