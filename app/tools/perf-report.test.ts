import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_BASELINE_PATH,
  readPerfBaseline,
  writePerfBaseline,
  writePerfReport,
  type PerfBaseline,
  type PerfReportSummary,
} from './perf-report';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'perf-report-test-'));
  tempDirs.push(dir);
  return dir;
}

function makeStats(medianMs: number, p95Ms: number) {
  return {
    samples: 10,
    medianMs,
    p95Ms,
    maxMs: p95Ms + 1,
    medianFramePct: Math.round((medianMs / 16.7) * 1000) / 10,
    p95FramePct: Math.round((p95Ms / 16.7) * 1000) / 10,
  };
}

function writeSampleResults(
  dir: string,
  overrides?: {
    readonly frameMedianMs?: number;
    readonly frameP95Ms?: number;
    readonly rebuildMedianMs?: number;
    readonly pickP95Ms?: number;
    readonly boxSelectMedianMs?: number;
    readonly projectionSyncP95Ms?: number;
    readonly solver250PlainMedianMs?: number;
    readonly solver500LiveP95Ms?: number;
  },
): void {
  writeFileSync(
    join(dir, 'frame-time.json'),
    JSON.stringify({
      note: 'software WebGL',
      rows: [
        {
          triangles: 100000,
          frames: 90,
          medianMs: overrides?.frameMedianMs ?? 66.7,
          p95Ms: overrides?.frameP95Ms ?? 83.3,
          maxMs: 150.1,
          longTasks: 89,
        },
      ],
    }),
  );
  writeFileSync(
    join(dir, 'fixtures.json'),
    JSON.stringify({
      note: 'CPU only',
      rows: [
        {
          triangles: 100000,
          samples: 7,
          sceneRebuildCpuMs: overrides?.rebuildMedianMs ?? 380.16,
          sceneRebuildCpuP95Ms: 467.7,
          pickMs: 0.12,
          pickP95Ms: overrides?.pickP95Ms ?? 0.34,
          boxSelectMs: overrides?.boxSelectMedianMs ?? 0.38,
          boxSelectP95Ms: 0.92,
        },
      ],
      projectionSync200Ms: 0.68,
      projectionSync200P95Ms: overrides?.projectionSyncP95Ms ?? 1.6,
      displayScene100TicksMs: 0.19,
      displayScene100TicksP95Ms: 0.26,
    }),
  );
  writeFileSync(
    join(dir, 'solver-time.json'),
    JSON.stringify({
      frameBudgetMs: 16.7,
      rows: [
        {
          targetEntities: 250,
          entities: 249,
          constraints: 167,
          dimensions: 6,
          plain: makeStats(overrides?.solver250PlainMedianMs ?? 2.72, 3.95),
          drag: makeStats(2.95, 3.43),
          blockedDrag: makeStats(20.7, 23.5),
          liveBlockedDrag: makeStats(3.23, 22.47),
          workerCloneMedianMs: 0.31,
          workerCloneFramePct: 1.9,
        },
        {
          targetEntities: 500,
          entities: 505,
          constraints: 335,
          dimensions: 6,
          plain: makeStats(11.19, 13.36),
          drag: makeStats(11.08, 12.48),
          blockedDrag: makeStats(75.05, 77.94),
          liveBlockedDrag: makeStats(11.44, overrides?.solver500LiveP95Ms ?? 79.25),
          workerCloneMedianMs: 0.78,
          workerCloneFramePct: 4.7,
        },
      ],
    }),
  );
}

function makeSampleBaseline(): PerfBaseline {
  return {
    schemaVersion: 1,
    recordedAt: '2026-12-14',
    regressionThresholdPct: 10,
    frame: {
      rows: [{ triangles: 99856, medianMs: 66.66, p95Ms: 83.34 }],
    },
    fixtures: {
      rows: [
        {
          triangles: 99856,
          sceneRebuildCpuMs: 380.16,
          sceneRebuildCpuP95Ms: 467.7,
          pickMs: 0.12,
          pickP95Ms: 0.34,
          boxSelectMs: 0.38,
          boxSelectP95Ms: 0.92,
        },
      ],
      projectionSync200Ms: 0.68,
      projectionSync200P95Ms: 1.6,
      displayScene100TicksMs: 0.19,
      displayScene100TicksP95Ms: 0.26,
    },
    solver: {
      rows: [
        {
          targetEntities: 250,
          plain: { medianMs: 2.72, p95Ms: 3.95 },
          drag: { medianMs: 2.95, p95Ms: 3.43 },
          blockedDrag: { medianMs: 20.7, p95Ms: 23.5 },
          liveBlockedDrag: { medianMs: 3.23, p95Ms: 22.47 },
        },
        {
          targetEntities: 500,
          plain: { medianMs: 11.19, p95Ms: 13.36 },
          drag: { medianMs: 11.08, p95Ms: 12.48 },
          blockedDrag: { medianMs: 75.05, p95Ms: 77.94 },
          liveBlockedDrag: { medianMs: 11.44, p95Ms: 79.25 },
        },
      ],
    },
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('perf-report', () => {
  it('formats frame, fixture, and 250/500-entity solver tables and passes within <= 10%', () => {
    const dir = makeTempDir();
    const baselinePath = join(dir, 'baseline.json');
    writeFileSync(baselinePath, JSON.stringify(makeSampleBaseline()));
    // 418.176 / 380.16 === 1.10 exactly (+10.0% boundary must NOT trigger > 10% regression)
    writeSampleResults(dir, { rebuildMedianMs: 418.176 });

    const { summary, markdown } = writePerfReport(dir, undefined, { baselinePath });
    expect(summary.blocking).toBe(false);
    expect(summary.ratchet.blocking).toBe(false);
    expect(summary.ratchet.baselineFound).toBe(true);
    expect(summary.ratchet.regressionCount).toBe(0);
    expect(summary.ratchet.comparedCount).toBe(28);
    expect(markdown).toContain('0 regressions > 10% vs baseline');
    expect(markdown).toContain('100,000');
    expect(markdown).toContain('418.176 / 467.7');
    expect(markdown).toContain('0.12 / 0.34');
    expect(markdown).toContain('**250**');
    expect(markdown).toContain('**500**');

    const writtenJson = JSON.parse(
      readFileSync(join(dir, 'perf-report.json'), 'utf8'),
    ) as PerfReportSummary;
    expect(writtenJson.blocking).toBe(false);
    expect(writtenJson.ratchet.regressionCount).toBe(0);
    expect(writtenJson.solver?.rows).toHaveLength(2);
  });

  it('flags >10% regressions across frame, rebuild, pick, boxSelect, helper, and solver without blocking', () => {
    const dir = makeTempDir();
    const baselinePath = join(dir, 'baseline.json');
    writeFileSync(baselinePath, JSON.stringify(makeSampleBaseline()));
    writeSampleResults(dir, {
      frameMedianMs: 80.0, // +20.0%
      frameP95Ms: 100.0, // +20.0%
      rebuildMedianMs: 456.2, // +20.0%
      pickP95Ms: 0.41, // +20.6%
      boxSelectMedianMs: 0.5, // +31.6%
      projectionSyncP95Ms: 1.92, // +20.0%
      solver250PlainMedianMs: 3.26, // +19.9%
      solver500LiveP95Ms: 95.1, // +20.0%
    });

    const { summary, markdown } = writePerfReport(dir, undefined, { baselinePath });
    expect(summary.blocking).toBe(false);
    expect(summary.ratchet.blocking).toBe(false);
    expect(summary.ratchet.regressionCount).toBe(8);
    expect(summary.ratchet.regressions[0]?.deltaPct).toBeGreaterThanOrEqual(
      summary.ratchet.regressions[summary.ratchet.regressions.length - 1]?.deltaPct ?? 0,
    );
    expect(summary.ratchet.regressions.map((r) => `${r.category}:${r.stat}`)).toEqual(
      expect.arrayContaining([
        'frame:median',
        'frame:p95',
        'rebuild:median',
        'pick:p95',
        'boxSelect:median',
        'helper:p95',
        'solver:median',
        'solver:p95',
      ]),
    );
    expect(markdown).toContain('WARNING (report-only, non-blocking)');
    expect(markdown).toContain('250 entities (plain)');
    expect(markdown).toContain('500 entities (liveBlockedDrag)');
  });

  it('handles missing input files and missing baseline gracefully without throwing', () => {
    const dir = makeTempDir();
    const missingBaseline = join(dir, 'does-not-exist.json');
    const { summary, markdown } = writePerfReport(dir, undefined, {
      baselinePath: missingBaseline,
    });
    expect(summary.frame).toBeNull();
    expect(summary.fixtures).toBeNull();
    expect(summary.solver).toBeNull();
    expect(summary.ratchet.baselineFound).toBe(false);
    expect(summary.ratchet.regressionCount).toBe(0);
    expect(markdown.match(/Not collected in this run\./g)).toHaveLength(3);
    expect(markdown).toContain('Baseline file not found');
    expect(readFileSync(join(dir, 'perf-report.md'), 'utf8')).toContain(
      'Not collected in this run.',
    );
  });

  it('appends the markdown report including Baseline Ratchet to GITHUB_STEP_SUMMARY', () => {
    const dir = makeTempDir();
    const baselinePath = join(dir, 'baseline.json');
    writeFileSync(baselinePath, JSON.stringify(makeSampleBaseline()));
    const summaryFile = join(dir, 'step-summary.md');
    writeFileSync(summaryFile, 'Existing summary\n', 'utf8');
    writePerfReport(dir, summaryFile, { baselinePath });
    const content = readFileSync(summaryFile, 'utf8');
    expect(content).toContain('Existing summary');
    expect(content).toContain('# 3DAnywhere Performance Report');
    expect(content).toContain('## 0. Baseline Ratchet (>10% Regression Check — Report Only)');
  });

  it('updates baseline JSON from perf-results while preserving uncollected sections', () => {
    const dir = makeTempDir();
    const baselinePath = join(dir, 'baseline.json');
    writeFileSync(baselinePath, JSON.stringify(makeSampleBaseline()));
    writeSampleResults(dir, { frameMedianMs: 55.5 });
    // Remove frame-time.json to verify partial refresh keeps existing frame rows
    rmSync(join(dir, 'frame-time.json'));

    const updated = writePerfBaseline(dir, baselinePath, '2026-12-15');
    expect(updated.recordedAt).toBe('2026-12-15');
    expect(updated.frame?.rows).toEqual(makeSampleBaseline().frame?.rows);
    expect(updated.fixtures?.rows[0]?.triangles).toBe(100000);
    expect(updated.solver?.rows).toHaveLength(2);
  });

  it('loads the committed e2e/perf/baseline.json cleanly with 10..500 solver rows', () => {
    const committed = readPerfBaseline(DEFAULT_BASELINE_PATH);
    expect(committed).not.toBeNull();
    expect(committed?.regressionThresholdPct).toBe(10);
    expect(committed?.frame?.rows).toHaveLength(3);
    expect(committed?.fixtures?.rows).toHaveLength(3);
    expect(committed?.solver?.rows.map((r) => r.targetEntities)).toEqual([10, 40, 100, 250, 500]);
  });
});
