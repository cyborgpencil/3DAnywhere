import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type FrameTimeRow = {
  readonly triangles: number;
  readonly frames: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly longTasks: number;
  readonly longTaskTotalMs?: number;
};

export type FrameTimeReport = {
  readonly note?: string;
  readonly rows: readonly FrameTimeRow[];
};

export type FixturesRow = {
  readonly triangles: number;
  readonly samples?: number;
  readonly sceneRebuildCpuMs: number;
  readonly sceneRebuildCpuP95Ms?: number;
  readonly pickMs: number;
  readonly pickP95Ms?: number;
  readonly boxSelectMs: number;
  readonly boxSelectP95Ms?: number;
};

export type FixturesReport = {
  readonly note?: string;
  readonly rows: readonly FixturesRow[];
  readonly projectionSync200Ms?: number;
  readonly projectionSync200P95Ms?: number;
  readonly displayScene100TicksMs?: number;
  readonly displayScene100TicksP95Ms?: number;
};

export type SolverStats = {
  readonly samples: number;
  readonly medianMs: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly medianFramePct: number;
  readonly p95FramePct: number;
};

export type SolverRow = {
  readonly targetEntities: number;
  readonly entities: number;
  readonly constraints: number;
  readonly dimensions: number;
  readonly plain: SolverStats;
  readonly drag: SolverStats;
  readonly blockedDrag: SolverStats;
  readonly liveBlockedDrag: SolverStats;
  readonly workerCloneMedianMs: number;
  readonly workerCloneFramePct: number;
  readonly exceedsLiveBlockedMedian30Pct?: boolean;
  readonly exceedsLiveBlockedP95_60Pct?: boolean;
};

export type SolverReport = {
  readonly note?: string;
  readonly frameBudgetMs?: number;
  readonly rows: readonly SolverRow[];
};

export type PerfBaselineFrameRow = {
  readonly triangles: number;
  readonly medianMs: number;
  readonly p95Ms: number;
};

export type PerfBaselineFixtureRow = {
  readonly triangles: number;
  readonly sceneRebuildCpuMs: number;
  readonly sceneRebuildCpuP95Ms?: number;
  readonly pickMs: number;
  readonly pickP95Ms?: number;
  readonly boxSelectMs: number;
  readonly boxSelectP95Ms?: number;
};

export type PerfBaselineSolverPair = {
  readonly medianMs: number;
  readonly p95Ms: number;
};

export type PerfBaselineSolverRow = {
  readonly targetEntities: number;
  readonly plain: PerfBaselineSolverPair;
  readonly drag: PerfBaselineSolverPair;
  readonly blockedDrag: PerfBaselineSolverPair;
  readonly liveBlockedDrag: PerfBaselineSolverPair;
};

export type PerfBaseline = {
  readonly schemaVersion: 1;
  readonly recordedAt: string;
  readonly regressionThresholdPct: number;
  readonly note?: string;
  readonly frame?: { readonly rows: readonly PerfBaselineFrameRow[] };
  readonly fixtures?: {
    readonly rows: readonly PerfBaselineFixtureRow[];
    readonly projectionSync200Ms?: number;
    readonly projectionSync200P95Ms?: number;
    readonly displayScene100TicksMs?: number;
    readonly displayScene100TicksP95Ms?: number;
  };
  readonly solver?: { readonly rows: readonly PerfBaselineSolverRow[] };
};

export type PerfComparisonCategory =
  'frame' | 'rebuild' | 'pick' | 'boxSelect' | 'helper' | 'solver';

export type PerfComparisonEntry = {
  readonly category: PerfComparisonCategory;
  readonly metric: string;
  readonly stat: 'median' | 'p95';
  readonly baselineMs: number;
  readonly currentMs: number;
  readonly deltaMs: number;
  readonly deltaPct: number;
  readonly regressed: boolean;
};

export type PerfRatchetReport = {
  readonly blocking: false;
  readonly baselineFound: boolean;
  readonly baselineRecordedAt: string | null;
  readonly thresholdPct: number;
  readonly comparedCount: number;
  readonly regressionCount: number;
  readonly regressions: readonly PerfComparisonEntry[];
  readonly comparisons: readonly PerfComparisonEntry[];
};

export type PerfReportOptions = {
  readonly baselinePath?: string;
  readonly thresholdPct?: number;
};

export type PerfReportSummary = {
  readonly generatedAt: string;
  readonly blocking: false;
  readonly frameBudgetMs: number;
  readonly frame: FrameTimeReport | null;
  readonly fixtures: FixturesReport | null;
  readonly solver: SolverReport | null;
  readonly ratchet: PerfRatchetReport;
};

const DEFAULT_FRAME_BUDGET_MS = 16.7;
const DEFAULT_REGRESSION_THRESHOLD_PCT = 10;
const TRIANGLE_MATCH_TOLERANCE = 0.02;

export const DEFAULT_BASELINE_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../e2e/perf/baseline.json',
);

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function readJsonIfExists(filePath: string): unknown {
  if (!existsSync(filePath)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return null;
    return parsed;
  } catch {
    return null;
  }
}

function fmtNum(value: number | undefined, suffix = ''): string {
  return typeof value === 'number' && Number.isFinite(value) ? `${String(value)}${suffix}` : '—';
}

function fmtPair(median: number | undefined, p95: number | undefined, suffix = ''): string {
  return `${fmtNum(median, suffix)} / ${fmtNum(p95, suffix)}`;
}

function fmtSigned(value: number, suffix = ''): string {
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${String(value)}${suffix}`;
}

function isFinitePositive(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isFiniteNumber(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function matchTriangleRow<T extends { readonly triangles: number }>(
  rows: readonly T[] | undefined,
  triangles: number,
): T | undefined {
  if (!rows || rows.length === 0) return undefined;
  const exact = rows.find((row) => row.triangles === triangles);
  if (exact) return exact;
  let best: T | undefined;
  let bestRatio = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const denom = Math.max(1, Math.max(row.triangles, triangles));
    const ratio = Math.abs(row.triangles - triangles) / denom;
    if (ratio <= TRIANGLE_MATCH_TOLERANCE && ratio < bestRatio) {
      best = row;
      bestRatio = ratio;
    }
  }
  return best;
}

function recordComparison(
  entries: PerfComparisonEntry[],
  category: PerfComparisonCategory,
  metric: string,
  stat: 'median' | 'p95',
  baselineMs: number | undefined,
  currentMs: number | undefined,
  thresholdPct: number,
): void {
  if (!isFinitePositive(baselineMs) || !isFiniteNumber(currentMs)) return;
  const rawPct = ((currentMs - baselineMs) / baselineMs) * 100;
  entries.push({
    category,
    metric,
    stat,
    baselineMs,
    currentMs,
    deltaMs: round3(currentMs - baselineMs),
    deltaPct: round1(rawPct),
    regressed: rawPct > thresholdPct,
  });
}

/** Reads the committed perf baseline JSON when present; returns `null` if absent or invalid. */
export function readPerfBaseline(
  baselinePath: string = DEFAULT_BASELINE_PATH,
): PerfBaseline | null {
  const parsed = readJsonIfExists(baselinePath);
  if (!parsed) return null;
  return parsed as PerfBaseline;
}

/** Compares measured frame, fixture, and solver timings against `baseline` (report-only). */
export function comparePerfAgainstBaseline(
  input: {
    readonly frame: FrameTimeReport | null;
    readonly fixtures: FixturesReport | null;
    readonly solver: SolverReport | null;
  },
  baseline: PerfBaseline | null,
  thresholdPctOverride?: number,
): PerfRatchetReport {
  const thresholdPct =
    typeof thresholdPctOverride === 'number' && Number.isFinite(thresholdPctOverride)
      ? thresholdPctOverride
      : (baseline?.regressionThresholdPct ?? DEFAULT_REGRESSION_THRESHOLD_PCT);
  if (!baseline) {
    return {
      blocking: false,
      baselineFound: false,
      baselineRecordedAt: null,
      thresholdPct,
      comparedCount: 0,
      regressionCount: 0,
      regressions: [],
      comparisons: [],
    };
  }

  const comparisons: PerfComparisonEntry[] = [];

  for (const row of input.frame?.rows ?? []) {
    const baseRow = matchTriangleRow(baseline.frame?.rows, row.triangles);
    if (!baseRow) continue;
    const label = `${row.triangles.toLocaleString('en-US')} tris`;
    recordComparison(
      comparisons,
      'frame',
      label,
      'median',
      baseRow.medianMs,
      row.medianMs,
      thresholdPct,
    );
    recordComparison(comparisons, 'frame', label, 'p95', baseRow.p95Ms, row.p95Ms, thresholdPct);
  }

  for (const row of input.fixtures?.rows ?? []) {
    const baseRow = matchTriangleRow(baseline.fixtures?.rows, row.triangles);
    if (!baseRow) continue;
    const label = `${row.triangles.toLocaleString('en-US')} tris`;
    recordComparison(
      comparisons,
      'rebuild',
      label,
      'median',
      baseRow.sceneRebuildCpuMs,
      row.sceneRebuildCpuMs,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'rebuild',
      label,
      'p95',
      baseRow.sceneRebuildCpuP95Ms,
      row.sceneRebuildCpuP95Ms,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'pick',
      label,
      'median',
      baseRow.pickMs,
      row.pickMs,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'pick',
      label,
      'p95',
      baseRow.pickP95Ms,
      row.pickP95Ms,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'boxSelect',
      label,
      'median',
      baseRow.boxSelectMs,
      row.boxSelectMs,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'boxSelect',
      label,
      'p95',
      baseRow.boxSelectP95Ms,
      row.boxSelectP95Ms,
      thresholdPct,
    );
  }

  if (input.fixtures && baseline.fixtures) {
    recordComparison(
      comparisons,
      'helper',
      'projectionSync200',
      'median',
      baseline.fixtures.projectionSync200Ms,
      input.fixtures.projectionSync200Ms,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'helper',
      'projectionSync200',
      'p95',
      baseline.fixtures.projectionSync200P95Ms,
      input.fixtures.projectionSync200P95Ms,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'helper',
      'displayScene100Ticks',
      'median',
      baseline.fixtures.displayScene100TicksMs,
      input.fixtures.displayScene100TicksMs,
      thresholdPct,
    );
    recordComparison(
      comparisons,
      'helper',
      'displayScene100Ticks',
      'p95',
      baseline.fixtures.displayScene100TicksP95Ms,
      input.fixtures.displayScene100TicksP95Ms,
      thresholdPct,
    );
  }

  for (const row of input.solver?.rows ?? []) {
    const baseRow = baseline.solver?.rows.find(
      (candidate) => candidate.targetEntities === row.targetEntities,
    );
    if (!baseRow) continue;
    const solverKeys = ['plain', 'drag', 'blockedDrag', 'liveBlockedDrag'] as const;
    for (const key of solverKeys) {
      const label = `${String(row.targetEntities)} entities (${key})`;
      recordComparison(
        comparisons,
        'solver',
        label,
        'median',
        baseRow[key].medianMs,
        row[key].medianMs,
        thresholdPct,
      );
      recordComparison(
        comparisons,
        'solver',
        label,
        'p95',
        baseRow[key].p95Ms,
        row[key].p95Ms,
        thresholdPct,
      );
    }
  }

  const regressions = comparisons
    .filter((entry) => entry.regressed)
    .sort((a, b) => b.deltaPct - a.deltaPct);

  return {
    blocking: false,
    baselineFound: true,
    baselineRecordedAt: baseline.recordedAt.length > 0 ? baseline.recordedAt : null,
    thresholdPct,
    comparedCount: comparisons.length,
    regressionCount: regressions.length,
    regressions,
    comparisons,
  };
}

/** Reads the three perf-harness JSON files from `resultsDir` without failing if any are absent. */
export function buildPerfReportSummary(
  resultsDir: string,
  options?: PerfReportOptions,
): PerfReportSummary {
  const frame = readJsonIfExists(join(resultsDir, 'frame-time.json')) as FrameTimeReport | null;
  const fixtures = readJsonIfExists(join(resultsDir, 'fixtures.json')) as FixturesReport | null;
  const solver = readJsonIfExists(join(resultsDir, 'solver-time.json')) as SolverReport | null;
  const baseline = readPerfBaseline(options?.baselinePath ?? DEFAULT_BASELINE_PATH);
  const ratchet = comparePerfAgainstBaseline(
    { frame, fixtures, solver },
    baseline,
    options?.thresholdPct,
  );
  return {
    generatedAt: new Date().toISOString(),
    blocking: false,
    frameBudgetMs: solver?.frameBudgetMs ?? DEFAULT_FRAME_BUDGET_MS,
    frame,
    fixtures,
    solver,
    ratchet,
  };
}

/** Builds an updated baseline object from measured `summary`, keeping untouched sections from `existing`. */
export function buildBaselineFromSummary(
  summary: PerfReportSummary,
  existing: PerfBaseline | null = null,
  recordedAt: string = new Date().toISOString().slice(0, 10),
): PerfBaseline {
  const frameSection =
    summary.frame && summary.frame.rows.length > 0
      ? {
          rows: summary.frame.rows.map((row) => ({
            triangles: row.triangles,
            medianMs: row.medianMs,
            p95Ms: row.p95Ms,
          })),
        }
      : existing?.frame;

  const fixturesSection =
    summary.fixtures && summary.fixtures.rows.length > 0
      ? {
          rows: summary.fixtures.rows.map((row) => ({
            triangles: row.triangles,
            sceneRebuildCpuMs: row.sceneRebuildCpuMs,
            ...(isFiniteNumber(row.sceneRebuildCpuP95Ms)
              ? { sceneRebuildCpuP95Ms: row.sceneRebuildCpuP95Ms }
              : {}),
            pickMs: row.pickMs,
            ...(isFiniteNumber(row.pickP95Ms) ? { pickP95Ms: row.pickP95Ms } : {}),
            boxSelectMs: row.boxSelectMs,
            ...(isFiniteNumber(row.boxSelectP95Ms) ? { boxSelectP95Ms: row.boxSelectP95Ms } : {}),
          })),
          ...(isFiniteNumber(summary.fixtures.projectionSync200Ms)
            ? { projectionSync200Ms: summary.fixtures.projectionSync200Ms }
            : {}),
          ...(isFiniteNumber(summary.fixtures.projectionSync200P95Ms)
            ? { projectionSync200P95Ms: summary.fixtures.projectionSync200P95Ms }
            : {}),
          ...(isFiniteNumber(summary.fixtures.displayScene100TicksMs)
            ? { displayScene100TicksMs: summary.fixtures.displayScene100TicksMs }
            : {}),
          ...(isFiniteNumber(summary.fixtures.displayScene100TicksP95Ms)
            ? { displayScene100TicksP95Ms: summary.fixtures.displayScene100TicksP95Ms }
            : {}),
        }
      : existing?.fixtures;

  const solverSection =
    summary.solver && summary.solver.rows.length > 0
      ? {
          rows: summary.solver.rows.map((row) => ({
            targetEntities: row.targetEntities,
            plain: { medianMs: row.plain.medianMs, p95Ms: row.plain.p95Ms },
            drag: { medianMs: row.drag.medianMs, p95Ms: row.drag.p95Ms },
            blockedDrag: { medianMs: row.blockedDrag.medianMs, p95Ms: row.blockedDrag.p95Ms },
            liveBlockedDrag: {
              medianMs: row.liveBlockedDrag.medianMs,
              p95Ms: row.liveBlockedDrag.p95Ms,
            },
          })),
        }
      : existing?.solver;

  return {
    schemaVersion: 1,
    recordedAt,
    regressionThresholdPct: existing?.regressionThresholdPct ?? DEFAULT_REGRESSION_THRESHOLD_PCT,
    note:
      existing?.note ??
      'Recorded Phase 1 perf baseline (docs/reference/perf/README.md). Refresh with npm run perf:baseline:update in app/.',
    ...(frameSection ? { frame: frameSection } : {}),
    ...(fixturesSection ? { fixtures: fixturesSection } : {}),
    ...(solverSection ? { solver: solverSection } : {}),
  };
}

/** Writes an updated baseline JSON file from `resultsDir`, preserving sections not in `resultsDir`. */
export function writePerfBaseline(
  resultsDir: string,
  baselinePath: string = DEFAULT_BASELINE_PATH,
  recordedAt?: string,
): PerfBaseline {
  const existing = readPerfBaseline(baselinePath);
  const summary = buildPerfReportSummary(resultsDir, { baselinePath });
  const next = buildBaselineFromSummary(summary, existing, recordedAt);
  mkdirSync(dirname(baselinePath), { recursive: true });
  writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return next;
}

function formatRatchetSection(ratchet: PerfRatchetReport): readonly string[] {
  const lines: string[] = [
    `## 0. Baseline Ratchet (>${String(ratchet.thresholdPct)}% Regression Check — Report Only)`,
    '',
  ];
  if (!ratchet.baselineFound) {
    lines.push('Baseline file not found; skipped regression comparison.', '');
    return lines;
  }
  const recorded = ratchet.baselineRecordedAt ?? 'unknown';
  if (ratchet.comparedCount === 0) {
    lines.push(
      `Baseline (${recorded}) loaded, but no matching metrics were collected in this run.`,
      '',
    );
    return lines;
  }
  if (ratchet.regressionCount === 0) {
    lines.push(
      `**PASS:** 0 of ${String(ratchet.comparedCount)} metrics regressed >${String(ratchet.thresholdPct)}% vs baseline (${recorded}).`,
      '',
    );
    return lines;
  }
  lines.push(
    `**WARNING (report-only, non-blocking):** ${String(ratchet.regressionCount)} of ${String(ratchet.comparedCount)} metrics regressed >${String(ratchet.thresholdPct)}% vs baseline (${recorded}).`,
    '',
    '| Category | Metric | Stat | Baseline ms | Current ms | Delta ms | Delta % |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
  );
  for (const reg of ratchet.regressions) {
    lines.push(
      `| ${reg.category} | ${reg.metric} | ${reg.stat} | ${String(reg.baselineMs)} | ${String(reg.currentMs)} | ${fmtSigned(reg.deltaMs)} | ${fmtSigned(reg.deltaPct, '%')} |`,
    );
  }
  lines.push('');
  return lines;
}

function formatFrameSection(frame: FrameTimeReport | null): readonly string[] {
  const lines: string[] = ['## 1. Frame Time (Orbit Probe)', ''];
  if (!frame || frame.rows.length === 0) {
    lines.push('Not collected in this run.', '');
    return lines;
  }
  if (frame.note) lines.push(`> ${frame.note}`, '');
  lines.push(
    '| Triangles | Frames | Median ms | p95 ms | Max ms | Long tasks |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  );
  for (const row of frame.rows) {
    lines.push(
      `| ${row.triangles.toLocaleString('en-US')} | ${String(row.frames)} | ${fmtNum(row.medianMs)} | ${fmtNum(row.p95Ms)} | ${fmtNum(row.maxMs)} | ${String(row.longTasks)} |`,
    );
  }
  lines.push('');
  return lines;
}

function formatFixturesSection(fixtures: FixturesReport | null): readonly string[] {
  const lines: string[] = ['## 2. Scene Rebuild, Pick & Box Select (CPU Fixtures)', ''];
  if (!fixtures || fixtures.rows.length === 0) {
    lines.push('Not collected in this run.', '');
    return lines;
  }
  if (fixtures.note) lines.push(`> ${fixtures.note}`, '');
  lines.push(
    '| Triangles | Rebuild median / p95 ms | Pick median / p95 ms | Box select median / p95 ms |',
    '| --- | ---: | ---: | ---: |',
  );
  for (const row of fixtures.rows) {
    lines.push(
      `| ${row.triangles.toLocaleString('en-US')} | ${fmtPair(row.sceneRebuildCpuMs, row.sceneRebuildCpuP95Ms)} | ${fmtPair(row.pickMs, row.pickP95Ms)} | ${fmtPair(row.boxSelectMs, row.boxSelectP95Ms)} |`,
    );
  }
  lines.push(
    '',
    `- \`projectionSync200\`: ${fmtPair(fixtures.projectionSync200Ms, fixtures.projectionSync200P95Ms, ' ms')}`,
    `- \`displayScene100Ticks\`: ${fmtPair(fixtures.displayScene100TicksMs, fixtures.displayScene100TicksP95Ms, ' ms')}`,
    '',
  );
  return lines;
}

function formatSolverSection(
  solver: SolverReport | null,
  frameBudgetMs: number,
): readonly string[] {
  const lines: string[] = ['## 3. Sketch Solver (`planegcs`, Main Thread)', ''];
  if (!solver || solver.rows.length === 0) {
    lines.push('Not collected in this run.', '');
    return lines;
  }
  if (solver.note) lines.push(`> ${solver.note}`, '');
  lines.push(
    `Decision rule for Phase 2 C36 solver worker: pointer-move solve stays <= 30% of ${String(frameBudgetMs)} ms frame (${String(Math.round(frameBudgetMs * 0.3 * 10) / 10)} ms) median and <= 60% (${String(Math.round(frameBudgetMs * 0.6 * 10) / 10)} ms) p95 on the reference phone.`,
    '',
    '| Target | Entities | Plain median / p95 ms | Drag median / p95 ms | Blocked exact median / p95 ms | Live blocked median / p95 ms (% of frame) | Clone median ms |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  );
  for (const row of solver.rows) {
    const highlight = row.targetEntities >= 250 ? '**' : '';
    const liveCell = `${fmtPair(row.liveBlockedDrag.medianMs, row.liveBlockedDrag.p95Ms)} (${fmtNum(row.liveBlockedDrag.medianFramePct, '%')} / ${fmtNum(row.liveBlockedDrag.p95FramePct, '%')})`;
    lines.push(
      `| ${highlight}${String(row.targetEntities)}${highlight} | ${String(row.entities)} | ${fmtPair(row.plain.medianMs, row.plain.p95Ms)} | ${fmtPair(row.drag.medianMs, row.drag.p95Ms)} | ${fmtPair(row.blockedDrag.medianMs, row.blockedDrag.p95Ms)} | ${liveCell} | ${fmtNum(row.workerCloneMedianMs)} |`,
    );
  }
  lines.push('');
  return lines;
}

/** Formats a Markdown perf report with baseline ratchet warnings, frame, fixture, and solver tables. */
export function formatPerfReportMarkdown(summary: PerfReportSummary): string {
  const { ratchet } = summary;
  const statusLine = !ratchet.baselineFound
    ? 'Non-blocking report (no baseline loaded)'
    : ratchet.regressionCount > 0
      ? `WARNING — ${String(ratchet.regressionCount)} regression(s) > ${String(ratchet.thresholdPct)}% vs baseline (report-only, never blocks merges)`
      : `Non-blocking Phase 2 ratchet report (0 regressions > ${String(ratchet.thresholdPct)}% vs baseline, never blocks merges)`;
  const lines: string[] = [
    '# 3DAnywhere Performance Report',
    '',
    `- **Status:** ${statusLine}`,
    `- **Generated:** ${summary.generatedAt}`,
    '- **Note:** Software WebGL in headless Chromium is slower than a desktop GPU or phone; use frame times for trend comparison only.',
    '',
    ...formatRatchetSection(ratchet),
    ...formatFrameSection(summary.frame),
    ...formatFixturesSection(summary.fixtures),
    ...formatSolverSection(summary.solver, summary.frameBudgetMs),
  ];
  return lines.join('\n');
}

/** Writes `perf-report.md` and `perf-report.json`, and appends to `stepSummaryPath` when set. */
export function writePerfReport(
  resultsDir: string,
  stepSummaryPath?: string,
  options?: PerfReportOptions,
): { readonly summary: PerfReportSummary; readonly markdown: string } {
  const summary = buildPerfReportSummary(resultsDir, options);
  const markdown = formatPerfReportMarkdown(summary);
  mkdirSync(resultsDir, { recursive: true });
  writeFileSync(join(resultsDir, 'perf-report.md'), markdown, 'utf8');
  writeFileSync(
    join(resultsDir, 'perf-report.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8',
  );
  if (stepSummaryPath) {
    appendFileSync(stepSummaryPath, `${markdown}\n`, 'utf8');
  }
  return { summary, markdown };
}

function parseCliArgs(argv: readonly string[]): {
  readonly updateBaseline: boolean;
  readonly baselinePath?: string;
  readonly thresholdPct?: number;
  readonly resultsDir: string;
} {
  let updateBaseline = false;
  let baselinePath: string | undefined;
  let thresholdPct: number | undefined;
  let positionalDir: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--update-baseline') {
      updateBaseline = true;
    } else if (arg === '--baseline' && argv[i + 1]) {
      baselinePath = resolve(argv[i + 1] ?? '');
      i += 1;
    } else if (arg === '--threshold' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed)) thresholdPct = parsed;
      i += 1;
    } else if (arg && !arg.startsWith('--') && !positionalDir) {
      positionalDir = arg;
    }
  }

  return {
    updateBaseline,
    ...(baselinePath ? { baselinePath } : {}),
    ...(thresholdPct !== undefined ? { thresholdPct } : {}),
    resultsDir: positionalDir ? resolve(positionalDir) : resolve('perf-results'),
  };
}

function main(): void {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.updateBaseline) {
    const targetBaseline = parsed.baselinePath ?? DEFAULT_BASELINE_PATH;
    const updated = writePerfBaseline(parsed.resultsDir, targetBaseline);
    process.stdout.write(
      `Updated perf baseline ${targetBaseline} (recordedAt=${updated.recordedAt}, frame=${String(updated.frame?.rows.length ?? 0)}, fixtures=${String(updated.fixtures?.rows.length ?? 0)}, solver=${String(updated.solver?.rows.length ?? 0)})\n`,
    );
    return;
  }
  const { markdown } = writePerfReport(parsed.resultsDir, process.env.GITHUB_STEP_SUMMARY, {
    ...(parsed.baselinePath ? { baselinePath: parsed.baselinePath } : {}),
    ...(parsed.thresholdPct !== undefined ? { thresholdPct: parsed.thresholdPct } : {}),
  });
  process.stdout.write(markdown);
}

const entryArg: string | undefined = process.argv[1];
const isMainModule =
  typeof entryArg === 'string' &&
  entryArg.length > 0 &&
  import.meta.url === pathToFileURL(entryArg).href;
if (isMainModule) {
  main();
}
