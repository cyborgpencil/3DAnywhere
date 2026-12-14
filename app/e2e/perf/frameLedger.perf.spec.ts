/// <reference types="node" />
// Device-ledger driver (npm run perf:ledger). Opens /spike and runs the same gesture ledger the
// owner runs. Software WebGL in headless Chromium is recorded, not treated as device data.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('gesture ledger at 10k, 50k, 100k and 500k triangles', async ({ page }) => {
  test.setTimeout(900_000);
  await page.goto('/spike?frameLedger=full');
  await expect(page.getByTestId('frame-ledger-status')).toHaveAttribute('data-state', 'done', {
    timeout: 840_000,
  });
  const text = await page.getByTestId('frame-ledger-json').innerText();
  const ledger = JSON.parse(text) as { rows: unknown[]; softwareRenderer: boolean };
  expect(ledger.rows.length).toBe(12);
  mkdirSync('perf-results', { recursive: true });
  writeFileSync('perf-results/frame-ledger.json', text.endsWith('\n') ? text : `${text}\n`);
  process.stdout.write(
    `frame-ledger softwareRenderer=${String(ledger.softwareRenderer)} rows=${String(ledger.rows.length)}\n`,
  );
});
