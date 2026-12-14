import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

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

export type PerfReportSummary = {
  readonly generatedAt: string;
  readonly blocking: false;
  readonly frameBudgetMs: number;
  readonly frame: FrameTimeReport | null;
  readonly fixtures: FixturesReport | null;
  readonly solver: SolverReport | null;
};

const DEFAULT_FRAME_BUDGET_MS = 16.7;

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

/** Reads the three perf-harness JSON files from `resultsDir` without failing if any are absent. */
export function buildPerfReportSummary(resultsDir: string): PerfReportSummary {
  const frame = readJsonIfExists(join(resultsDir, 'frame-time.json')) as FrameTimeReport | null;
  const fixtures = readJsonIfExists(join(resultsDir, 'fixtures.json')) as FixturesReport | null;
  const solver = readJsonIfExists(join(resultsDir, 'solver-time.json')) as SolverReport | null;
  return {
    generatedAt: new Date().toISOString(),
    blocking: false,
    frameBudgetMs: solver?.frameBudgetMs ?? DEFAULT_FRAME_BUDGET_MS,
    frame,
    fixtures,
    solver,
  };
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

/** Formats a Markdown perf report with frame, fixture, and 10..500-entity solver tables. */
export function formatPerfReportMarkdown(summary: PerfReportSummary): string {
  const lines: string[] = [
    '# 3DAnywhere Performance Report',
    '',
    `- **Status:** Non-blocking Phase 1 report (no merge gate, no ratchet)`,
    `- **Generated:** ${summary.generatedAt}`,
    '- **Note:** Software WebGL in headless Chromium is slower than a desktop GPU or phone; use frame times for trend comparison only.',
    '',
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
): { readonly summary: PerfReportSummary; readonly markdown: string } {
  const summary = buildPerfReportSummary(resultsDir);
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

function main(): void {
  const argDir = process.argv[2];
  const resultsDir = argDir ? resolve(argDir) : resolve('perf-results');
  const { markdown } = writePerfReport(resultsDir, process.env.GITHUB_STEP_SUMMARY);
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
