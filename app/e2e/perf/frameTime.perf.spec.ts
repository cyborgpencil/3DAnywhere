/// <reference types="node" />
// Perf harness, frame-time probe (ARCHITECTURE.md section 19, step 1; run with `npm run perf:frame`).
// Imports a synthetic STL of 10k, 100k and 500k triangles, then orbits with a middle-button drag
// and samples animation-frame deltas and long tasks in the page. Software WebGL in CI is far
// slower than a real GPU, so the numbers are recorded for trend and comparison, never enforced.
import { mkdirSync, writeFileSync } from 'node:fs';
import { env } from 'node:process';
import { expect, test, type Page } from '@playwright/test';
import { createHarnessClient, gotoApp } from '../drivers';
import { PERF_TRIANGLE_COUNTS, makeSphereMesh, toBinaryStl } from './meshFixture';

const ORBIT_MOVES = 90;
const FRAME_PAUSE_MS = 16;

type FrameStats = {
  readonly frames: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly longTasks: number;
  readonly longTaskTotalMs: number;
};

async function startProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const probe = { deltas: [] as number[], long: [] as number[], running: true, last: 0 };
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) probe.long.push(entry.duration);
    });
    observer.observe({ entryTypes: ['longtask'] });
    const tick = (now: number): void => {
      if (probe.last > 0) probe.deltas.push(now - probe.last);
      probe.last = now;
      if (probe.running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (globalThis as unknown as { perfProbe: typeof probe }).perfProbe = probe;
  });
}

async function stopProbe(page: Page): Promise<FrameStats> {
  return page.evaluate(() => {
    const probe = (
      globalThis as unknown as {
        perfProbe: { deltas: number[]; long: number[]; running: boolean };
      }
    ).perfProbe;
    probe.running = false;
    const sorted = [...probe.deltas].sort((a, b) => a - b);
    const at = (q: number): number =>
      sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
    const round = (n: number): number => Math.round(n * 100) / 100;
    return {
      frames: sorted.length,
      medianMs: round(at(0.5)),
      p95Ms: round(at(0.95)),
      maxMs: round(sorted[sorted.length - 1] ?? 0),
      longTasks: probe.long.length,
      longTaskTotalMs: round(probe.long.reduce((a, b) => a + b, 0)),
    };
  });
}

async function orbit(page: Page): Promise<void> {
  await page.mouse.move(640, 360);
  await page.mouse.down({ button: 'middle' });
  for (let i = 1; i <= ORBIT_MOVES; i += 1) {
    await page.mouse.move(640 + i * 3, 360 + Math.sin(i / 8) * 40);
    await page.waitForTimeout(FRAME_PAUSE_MS);
  }
  await page.mouse.up({ button: 'middle' });
}

test('orbit frame time with an imported mesh at 10k, 100k and 500k triangles', async ({ page }) => {
  test.setTimeout(900_000);
  const perfQuery = env.PERF_QUERY ? `?${env.PERF_QUERY.replace(/^\?/, '')}` : undefined;
  const rows: Array<{ triangles: number } & FrameStats> = [];
  for (const target of PERF_TRIANGLE_COUNTS) {
    const mesh = makeSphereMesh(target);
    await gotoApp(page, perfQuery);
    const harness = createHarnessClient(page);
    // From the second load on, the autosave recovery prompt covers the app and hides the 3D view.
    // It can appear well after load on slow CI runners, so wait for launch to settle first, then
    // dismiss it so each row starts clean (the 100k row timed out on it).
    await expect
      .poll(async () => (await harness.readHarnessState()).launch.status, { timeout: 60_000 })
      .toMatch(/^(ready|recovery-needed)$/);
    if ((await harness.readHarnessState()).launch.status === 'recovery-needed') {
      await page.getByTestId('recovery-prompt-discard').click();
      await expect(page.getByTestId('recovery-prompt')).toHaveCount(0);
    }
    await harness.reset({ deterministicIds: true, withActiveSketch: true });
    await page.getByTestId('file-open-input').setInputFiles({
      name: `perf-${String(mesh.triangleCount)}.stl`,
      mimeType: 'model/stl',
      buffer: Buffer.from(toBinaryStl(mesh)),
    });
    await page.getByTestId('mode-dropdown').click();
    await page.getByTestId('mode-part').click();
    await expect(page.getByTestId('world-view-canvas')).not.toHaveAttribute(
      'data-solid-count',
      '0',
      { timeout: 120_000 },
    );
    await page.waitForTimeout(500);
    await startProbe(page);
    await orbit(page);
    const stats = await stopProbe(page);
    rows.push({ triangles: mesh.triangleCount, ...stats });
    process.stdout.write(`perf ${JSON.stringify(rows[rows.length - 1])}\n`);
    expect(stats.frames).toBeGreaterThan(0);
  }
  mkdirSync('perf-results', { recursive: true });
  writeFileSync(
    'perf-results/frame-time.json',
    `${JSON.stringify({ note: 'software WebGL in headless Chromium; recorded, not enforced', rows }, null, 2)}\n`,
  );
});
