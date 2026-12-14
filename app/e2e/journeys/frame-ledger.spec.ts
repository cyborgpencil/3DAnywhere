// /spike frame-time ledger smoke (desktop only). The full 10k–500k ledger and the 5-minute
// sustain are owner runs from the page; this checks that a short orbit writes a copyable ledger.
import { expect, test } from '@playwright/test';

test.describe('frame-time ledger on /spike', () => {
  test('a short orbit writes p50, p95, p99 and dropped-frame percentage', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-mouse', 'Ledger smoke runs once');
    test.setTimeout(120_000);
    await page.goto('/spike?frameLedger=smoke');
    await expect(page.getByTestId('frame-ledger-card')).toBeVisible();
    await expect(page.getByTestId('frame-ledger-status')).toHaveAttribute('data-state', 'done', {
      timeout: 60_000,
    });
    const text = await page.getByTestId('frame-ledger-json').innerText();
    const ledger = JSON.parse(text) as {
      kind: string;
      rows: Array<{
        gesture: string;
        frames: number;
        p50Ms: number;
        p95Ms: number;
        p99Ms: number;
        droppedFramePct: number;
      }>;
      sustained: unknown;
    };
    expect(ledger.kind).toBe('frame-time-ledger');
    expect(ledger.rows.length).toBeGreaterThan(0);
    const row = ledger.rows[0];
    expect(row?.gesture).toBe('orbit');
    expect(row?.frames).toBeGreaterThan(0);
    expect(row?.p50Ms).toBeGreaterThan(0);
    expect(row?.p95Ms).toBeGreaterThan(0);
    expect(row?.p99Ms).toBeGreaterThan(0);
    expect(row?.droppedFramePct).toBeGreaterThanOrEqual(0);
    expect(ledger.sustained).toBeNull();
    await expect(page.getByTestId('frame-ledger-copy-json')).toBeEnabled();
    await expect(page.getByTestId('frame-ledger-copy-csv')).toBeEnabled();
  });
});
