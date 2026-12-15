import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildVisualReport,
  compareVisualStabilityRuns,
  formatVisualReportMarkdown,
  writeVisualReportFiles,
  type VisualResultInput,
} from './visual-report';

function sampleResult(overrides: Partial<VisualResultInput> = {}): VisualResultInput {
  return {
    project: 'desktop-visual',
    sceneId: 'fixture-box-iso',
    label: 'Box ISO',
    width: 1280,
    height: 720,
    sha256: 'abc123def4560000',
    hasBaseline: true,
    changedPixels: 0,
    changedRatio: 0,
    matches: true,
    diffPath: null,
    ...overrides,
  };
}

describe('visual-report (P2-D report-only aggregator)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles empty results gracefully without throwing', () => {
    const report = buildVisualReport([]);
    expect(report.blocking).toBe(false);
    expect(report.totalScenes).toBe(0);
    expect(formatVisualReportMarkdown(report)).toContain('No `visual-results/results-*.json`');
  });

  it('sorts drift warnings first and summarizes counts', () => {
    const report = buildVisualReport([
      sampleResult({
        sceneId: 'fixture-box-iso',
        changedPixels: 0,
        changedRatio: 0,
        matches: true,
      }),
      sampleResult({
        project: 'inner-screen-visual',
        sceneId: 'fixture-sphere-persp',
        width: 752,
        height: 835,
        changedPixels: 5000,
        changedRatio: 0.008,
        matches: false,
      }),
      sampleResult({
        sceneId: 'fixture-box-xray',
        hasBaseline: false,
        changedPixels: 0,
        changedRatio: 0,
        matches: true,
      }),
    ]);

    expect(report.matchedCount).toBe(1);
    expect(report.warningCount).toBe(1);
    expect(report.noBaselineCount).toBe(1);
    expect(report.rows[0]?.sceneId).toBe('fixture-sphere-persp');
    expect(report.rows[0]?.status).toBe('drift-warning');
    const md = formatVisualReportMarkdown(report);
    expect(md).toContain('WARN (>threshold)');
    expect(md).toContain('NO BASELINE');
    expect(md).toContain('PASS');
  });

  it('verifies stability across 3 runs and flags hash drift', () => {
    const run1 = [
      sampleResult({ sceneId: 'a', sha256: 'hash-a' }),
      sampleResult({ sceneId: 'b', sha256: 'hash-b' }),
    ];
    const run2 = [
      sampleResult({ sceneId: 'a', sha256: 'hash-a' }),
      sampleResult({ sceneId: 'b', sha256: 'hash-b' }),
    ];
    const run3Same = [
      sampleResult({ sceneId: 'a', sha256: 'hash-a' }),
      sampleResult({ sceneId: 'b', sha256: 'hash-b' }),
    ];
    expect(compareVisualStabilityRuns([run1, run2, run3Same])).toEqual({
      stable: true,
      runCount: 3,
      sceneCount: 2,
      mismatches: [],
    });

    const run3Drift = [
      sampleResult({ sceneId: 'a', sha256: 'hash-a-drifted' }),
      sampleResult({ sceneId: 'b', sha256: 'hash-b' }),
    ];
    const drifted = compareVisualStabilityRuns([run1, run2, run3Drift]);
    expect(drifted.stable).toBe(false);
    expect(drifted.mismatches).toEqual([
      { key: 'desktop-visual/a', hashes: ['hash-a', 'hash-a', 'hash-a-drifted'] },
    ]);
  });

  it('writes visual-report.json, visual-report.md, and appends to GITHUB_STEP_SUMMARY', () => {
    const dir = mkdtempSync(join(tmpdir(), 'visual-report-test-'));
    tempDirs.push(dir);
    writeFileSync(
      join(dir, 'results-desktop-visual-fixture-box-iso.json'),
      JSON.stringify(sampleResult()),
    );
    const summaryPath = join(dir, 'summary.md');

    const report = writeVisualReportFiles({ resultsDir: dir, summaryPath });
    expect(report.totalScenes).toBe(1);
    expect(readFileSync(join(dir, 'visual-report.md'), 'utf8')).toContain('fixture-box-iso');
    expect(readFileSync(summaryPath, 'utf8')).toContain('Viewport visual regression report');
  });
});
