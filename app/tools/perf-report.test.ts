import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writePerfReport, type PerfReportSummary } from './perf-report';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'perf-report-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('perf-report', () => {
  it('formats frame, fixture, and 250/500-entity solver tables with median and p95', () => {
    const dir = makeTempDir();
    writeFileSync(
      join(dir, 'frame-time.json'),
      JSON.stringify({
        note: 'software WebGL',
        rows: [
          {
            triangles: 100000,
            frames: 90,
            medianMs: 66.7,
            p95Ms: 116.7,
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
            sceneRebuildCpuMs: 245.1,
            sceneRebuildCpuP95Ms: 268.4,
            pickMs: 0.11,
            pickP95Ms: 0.19,
            boxSelectMs: 0.51,
            boxSelectP95Ms: 0.72,
          },
        ],
        projectionSync200Ms: 0.65,
        projectionSync200P95Ms: 0.91,
        displayScene100TicksMs: 0.17,
        displayScene100TicksP95Ms: 0.24,
      }),
    );
    const makeStats = (medianMs: number, p95Ms: number) => ({
      samples: 10,
      medianMs,
      p95Ms,
      maxMs: p95Ms + 1,
      medianFramePct: Math.round((medianMs / 16.7) * 1000) / 10,
      p95FramePct: Math.round((p95Ms / 16.7) * 1000) / 10,
    });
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
            plain: makeStats(1.8, 2.5),
            drag: makeStats(1.9, 2.7),
            blockedDrag: makeStats(14.1, 19.6),
            liveBlockedDrag: makeStats(2.1, 16.2),
            workerCloneMedianMs: 0.31,
            workerCloneFramePct: 1.9,
          },
          {
            targetEntities: 500,
            entities: 505,
            constraints: 335,
            dimensions: 6,
            plain: makeStats(4.9, 6.4),
            drag: makeStats(5.2, 7.1),
            blockedDrag: makeStats(38.4, 49.2),
            liveBlockedDrag: makeStats(5.8, 39.1),
            workerCloneMedianMs: 0.78,
            workerCloneFramePct: 4.7,
          },
        ],
      }),
    );

    const { summary, markdown } = writePerfReport(dir);
    expect(summary.blocking).toBe(false);
    expect(markdown).toContain('Non-blocking Phase 1 report');
    expect(markdown).toContain('100,000');
    expect(markdown).toContain('245.1 / 268.4');
    expect(markdown).toContain('0.11 / 0.19');
    expect(markdown).toContain('**250**');
    expect(markdown).toContain('**500**');
    expect(markdown).toContain('5.8 / 39.1');

    const writtenJson = JSON.parse(
      readFileSync(join(dir, 'perf-report.json'), 'utf8'),
    ) as PerfReportSummary;
    expect(writtenJson.blocking).toBe(false);
    expect(writtenJson.solver?.rows).toHaveLength(2);
  });

  it('handles missing input files gracefully without throwing', () => {
    const dir = makeTempDir();
    const { summary, markdown } = writePerfReport(dir);
    expect(summary.frame).toBeNull();
    expect(summary.fixtures).toBeNull();
    expect(summary.solver).toBeNull();
    expect(markdown.match(/Not collected in this run\./g)).toHaveLength(3);
    expect(readFileSync(join(dir, 'perf-report.md'), 'utf8')).toContain(
      'Not collected in this run.',
    );
  });

  it('appends the markdown report to GITHUB_STEP_SUMMARY when provided', () => {
    const dir = makeTempDir();
    const summaryFile = join(dir, 'step-summary.md');
    writeFileSync(summaryFile, 'Existing summary\n', 'utf8');
    writePerfReport(dir, summaryFile);
    const content = readFileSync(summaryFile, 'utf8');
    expect(content).toContain('Existing summary');
    expect(content).toContain('# 3DAnywhere Performance Report');
  });
});
