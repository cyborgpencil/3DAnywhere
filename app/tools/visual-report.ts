import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type VisualResultInput = {
  readonly project: string;
  readonly sceneId: string;
  readonly label?: string | undefined;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly hasBaseline: boolean;
  readonly changedPixels: number;
  readonly changedRatio: number;
  readonly matches: boolean;
  readonly diffPath?: string | null | undefined;
  readonly capturedAt?: string | undefined;
};

export type VisualReportStatus = 'match' | 'drift-warning' | 'no-baseline';

export type VisualReportRow = VisualResultInput & {
  readonly status: VisualReportStatus;
};

export type VisualReport = {
  readonly generatedAt: string;
  readonly blocking: false;
  readonly maxDiffRatio: number;
  readonly totalScenes: number;
  readonly matchedCount: number;
  readonly warningCount: number;
  readonly noBaselineCount: number;
  readonly rows: readonly VisualReportRow[];
};

export type VisualStabilityMismatch = {
  readonly key: string;
  readonly hashes: readonly string[];
};

export type VisualStabilityResult = {
  readonly stable: boolean;
  readonly runCount: number;
  readonly sceneCount: number;
  readonly mismatches: readonly VisualStabilityMismatch[];
};

/** Classifies visual test entries into a non-blocking report sorted by diff ratio descending. */
export function buildVisualReport(
  entries: readonly VisualResultInput[],
  maxDiffRatio = 0.005,
): VisualReport {
  const rows: VisualReportRow[] = entries
    .map((entry): VisualReportRow => {
      const status: VisualReportStatus = !entry.hasBaseline
        ? 'no-baseline'
        : entry.matches && entry.changedRatio <= maxDiffRatio
          ? 'match'
          : 'drift-warning';
      return { ...entry, status };
    })
    .sort((a, b) => {
      if (b.changedRatio !== a.changedRatio) return b.changedRatio - a.changedRatio;
      return `${a.project}/${a.sceneId}`.localeCompare(`${b.project}/${b.sceneId}`);
    });

  return {
    generatedAt: new Date().toISOString(),
    blocking: false,
    maxDiffRatio,
    totalScenes: rows.length,
    matchedCount: rows.filter((r) => r.status === 'match').length,
    warningCount: rows.filter((r) => r.status === 'drift-warning').length,
    noBaselineCount: rows.filter((r) => r.status === 'no-baseline').length,
    rows,
  };
}

/** Verifies whether N consecutive runs produced identical SHA-256 hashes per scene and project. */
export function compareVisualStabilityRuns(
  runs: readonly (readonly VisualResultInput[])[],
): VisualStabilityResult {
  const byKey = new Map<string, string[]>();
  for (const run of runs) {
    for (const entry of run) {
      const key = `${entry.project}/${entry.sceneId}`;
      const list = byKey.get(key) ?? [];
      list.push(entry.sha256);
      byKey.set(key, list);
    }
  }
  const mismatches: VisualStabilityMismatch[] = [];
  for (const [key, hashes] of byKey.entries()) {
    const distinct = new Set(hashes);
    if (distinct.size !== 1 || hashes.length !== runs.length) {
      mismatches.push({ key, hashes });
    }
  }
  return {
    stable: runs.length > 0 && byKey.size > 0 && mismatches.length === 0,
    runCount: runs.length,
    sceneCount: byKey.size,
    mismatches,
  };
}

/** Formats the viewport visual report as GitHub-friendly Markdown (always report-only). */
export function formatVisualReportMarkdown(report: VisualReport): string {
  const pctLimit = `${(report.maxDiffRatio * 100).toFixed(2)}%`;
  const lines = [
    '## Viewport visual regression report (report-only, non-blocking)',
    '',
    `- **Scenes:** ${String(report.totalScenes)} | **Matched:** ${String(report.matchedCount)} | **Drift warnings (>${pctLimit}):** ${String(report.warningCount)} | **No baseline:** ${String(report.noBaselineCount)}`,
    '',
  ];
  if (report.rows.length === 0) {
    lines.push('No `visual-results/results-*.json` entries were found.');
    return `${lines.join('\n')}\n`;
  }
  lines.push(
    '| Project | Scene | Size | Diff px | Diff % | Hash | Status |',
    '| --- | --- | --- | ---: | ---: | --- | --- |',
  );
  for (const row of report.rows) {
    const diffPct = `${(row.changedRatio * 100).toFixed(4)}%`;
    const statusLabel =
      row.status === 'match'
        ? 'PASS'
        : row.status === 'drift-warning'
          ? 'WARN (>threshold)'
          : 'NO BASELINE';
    lines.push(
      `| ${row.project} | \`${row.sceneId}\` | ${String(row.width)}x${String(row.height)} | ${String(row.changedPixels)} | ${diffPct} | \`${row.sha256.slice(0, 12)}\` | ${statusLabel} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export function loadVisualResultEntries(resultsDir: string): VisualResultInput[] {
  if (!existsSync(resultsDir)) return [];
  const files = readdirSync(resultsDir)
    .filter((name) => name.startsWith('results-') && name.endsWith('.json'))
    .sort();
  return files.map((name) => {
    const raw = readFileSync(join(resultsDir, name), 'utf8');
    return JSON.parse(raw) as VisualResultInput;
  });
}

export function writeVisualReportFiles(options?: {
  readonly resultsDir?: string | undefined;
  readonly summaryPath?: string | undefined;
}): VisualReport {
  const resultsDir = options?.resultsDir ?? resolve(process.cwd(), 'visual-results');
  mkdirSync(resultsDir, { recursive: true });
  const entries = loadVisualResultEntries(resultsDir);
  const report = buildVisualReport(entries);
  const markdown = formatVisualReportMarkdown(report);
  writeFileSync(join(resultsDir, 'visual-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(join(resultsDir, 'visual-report.md'), markdown);
  if (options?.summaryPath) {
    mkdirSync(dirname(options.summaryPath), { recursive: true });
    appendFileSync(options.summaryPath, `\n${markdown}`);
  }
  return report;
}

const entryArg = process.argv.at(1);
const isMain =
  entryArg !== undefined &&
  pathToFileURL(resolve(entryArg)).href === pathToFileURL(fileURLToPath(import.meta.url)).href;

if (isMain) {
  const report = writeVisualReportFiles({ summaryPath: process.env.GITHUB_STEP_SUMMARY });
  process.stdout.write(formatVisualReportMarkdown(report));
}
