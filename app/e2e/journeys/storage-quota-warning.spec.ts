import { expect, test } from '@playwright/test';
import { createHarnessClient, gotoApp, resolveAppEntryPath } from '../drivers';

function entryUrl(): string {
  const base = resolveAppEntryPath();
  const url = new URL(base, 'http://127.0.0.1');
  if (!url.searchParams.has('3da-test')) {
    url.searchParams.set('3da-test', '1');
  }
  return `${url.pathname}${url.search}`;
}

test.describe('P2-F 80% Storage Quota Warning', () => {
  test('shows non-blocking warning at >= 80% usage, respects fold crease and 44 px touch targets, opens Snapshots, and dismisses', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'inner-screen-pen', 'Covered by desktop & inner touch.');
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.addInitScript(() => {
      const mb = 1024 * 1024;
      const estimate = () => Promise.resolve({ usage: 84 * mb, quota: 100 * mb });
      try {
        Object.defineProperty(navigator, 'storage', {
          configurable: true,
          value: {
            persist: () => Promise.resolve(true),
            persisted: () => Promise.resolve(true),
            estimate,
          },
        });
      } catch {
        // Ignore if navigator.storage cannot be redefined.
      }
    });

    const harness = createHarnessClient(page);
    await gotoApp(page, entryUrl());
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    const banner = page.getByTestId('storage-quota-warning');
    await expect(banner).toBeVisible();
    await expect(page.getByTestId('storage-quota-warning-title')).toHaveText('Storage 84% full');
    await expect(page.getByTestId('storage-quota-warning-detail')).toContainText(
      '84.0 MB of 100.0 MB used',
    );
    await expect(page.getByTestId('storage-quota-warning-export')).toBeVisible();

    if (testInfo.project.name === 'inner-screen-touch') {
      const box = await banner.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(376);
      for (const tid of [
        'storage-quota-warning-export',
        'storage-quota-warning-snapshots',
        'storage-quota-warning-dismiss',
      ]) {
        const btnBox = await page.getByTestId(tid).boundingBox();
        expect(btnBox).not.toBeNull();
        expect(btnBox?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(btnBox?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    }

    await page.getByTestId('storage-quota-warning-snapshots').click();
    await expect(page.getByTestId('files-menu')).toBeVisible();
    await expect(banner).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });

  test('stays hidden below 80%, appears dynamically on estimate crossing, and dismisses with Escape', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-mouse',
      'Dynamic estimate cross covered on desktop.',
    );
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.addInitScript(() => {
      const mb = 1024 * 1024;
      const win = window as unknown as { __3daQuotaState?: { usage: number; quota: number } };
      win.__3daQuotaState = { usage: 50 * mb, quota: 100 * mb };
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: {
          persist: () => Promise.resolve(true),
          persisted: () => Promise.resolve(true),
          estimate: () => Promise.resolve({ ...(win.__3daQuotaState ?? { usage: 0, quota: 0 }) }),
        },
      });
    });

    const harness = createHarnessClient(page);
    await gotoApp(page, entryUrl());
    await harness.reset({ deterministicIds: true, withActiveSketch: true });

    const banner = page.getByTestId('storage-quota-warning');
    await expect(banner).toHaveCount(0);

    await page.evaluate(() => {
      const mb = 1024 * 1024;
      const win = window as unknown as { __3daQuotaState?: { usage: number; quota: number } };
      win.__3daQuotaState = { usage: 82 * mb, quota: 100 * mb };
      window.dispatchEvent(new Event('3da:check-storage-quota'));
    });

    await expect(banner).toBeVisible();
    await expect(page.getByTestId('storage-quota-warning-title')).toHaveText('Storage 82% full');

    await page.keyboard.press('Escape');
    await expect(banner).toHaveCount(0);

    expect(consoleErrors).toEqual([]);
  });
});
