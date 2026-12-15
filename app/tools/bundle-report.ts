import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  INITIAL_LOAD_GZIP_BUDGET_BYTES,
  TOTAL_JS_GZIP_BUDGET_BYTES,
  WASM_GZIP_BUDGET_BYTES,
  gzipSumOf,
  htmlEntryNames,
  initialLoadNames,
  isSpikeEntry,
  isTestHarnessChunk,
  isWorkerAsset,
  jsGzipTotal,
  measureAssetSizes,
  wasmTotals,
  type AssetSize,
} from './check-budgets.ts';

export type BundleAssetGroup = 'initial' | 'lazy' | 'worker' | 'wasm' | 'excluded' | 'other';

export type BundleAssetEntry = {
  readonly name: string;
  readonly kind: AssetSize['kind'];
  readonly group: BundleAssetGroup;
  readonly rawBytes: number;
  readonly gzipBytes: number;
};

export type BundleGroupSummary = {
  readonly group: BundleAssetGroup;
  readonly count: number;
  readonly rawBytes: number;
  readonly gzipBytes: number;
};

export type BundleReport = {
  readonly initialLoadGzipBytes: number;
  readonly initialLoadBudgetBytes: number;
  readonly totalPrecachedJsGzipBytes: number;
  readonly totalPrecachedJsBudgetBytes: number;
  readonly wasmGzipBytes: number;
  readonly wasmBudgetBytes: number;
  readonly groups: readonly BundleGroupSummary[];
  readonly assets: readonly BundleAssetEntry[];
};

const GROUP_ORDER: readonly BundleAssetGroup[] = [
  'initial',
  'lazy',
  'worker',
  'wasm',
  'excluded',
  'other',
];

const GROUP_COLORS: Readonly<Record<BundleAssetGroup, string>> = {
  initial: '#0ea5e9',
  lazy: '#22c55e',
  worker: '#f59e0b',
  wasm: '#a855f7',
  excluded: '#64748b',
  other: '#94a3b8',
};

function classifyAsset(item: AssetSize, initial: ReadonlySet<string>): BundleAssetGroup {
  if (item.kind === 'wasm') return 'wasm';
  if (item.kind !== 'js') return 'other';
  if (isSpikeEntry(item.name) || isTestHarnessChunk(item.name)) return 'excluded';
  if (initial.has(item.name)) return 'initial';
  if (isWorkerAsset(item.name)) return 'worker';
  return 'lazy';
}

function summarizeGroups(assets: readonly BundleAssetEntry[]): readonly BundleGroupSummary[] {
  return GROUP_ORDER.map((group) => {
    const items = assets.filter((item) => item.group === group);
    return {
      group,
      count: items.length,
      rawBytes: items.reduce((sum, item) => sum + item.rawBytes, 0),
      gzipBytes: items.reduce((sum, item) => sum + item.gzipBytes, 0),
    };
  });
}

/** Builds a bundle size & treemap report from a built `dist/` folder using `check-budgets.ts` metrics. */
export function buildBundleReport(distDir: string): BundleReport {
  const assetsDir = join(distDir, 'assets');
  const sizes = measureAssetSizes(assetsDir);
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  const initial = initialLoadNames(
    htmlEntryNames(html),
    (name) => readFileSync(join(assetsDir, name), 'utf8'),
    sizes,
  );
  const assets: BundleAssetEntry[] = sizes
    .map((item) => ({
      name: item.name,
      kind: item.kind,
      group: classifyAsset(item, initial),
      rawBytes: item.rawBytes,
      gzipBytes: item.gzipBytes,
    }))
    .sort((a, b) => b.gzipBytes - a.gzipBytes);
  const wasm = wasmTotals(sizes);
  return {
    initialLoadGzipBytes: gzipSumOf(sizes, initial),
    initialLoadBudgetBytes: INITIAL_LOAD_GZIP_BUDGET_BYTES,
    totalPrecachedJsGzipBytes: jsGzipTotal(sizes),
    totalPrecachedJsBudgetBytes: TOTAL_JS_GZIP_BUDGET_BYTES,
    wasmGzipBytes: wasm.gzip,
    wasmBudgetBytes: WASM_GZIP_BUDGET_BYTES,
    groups: summarizeGroups(assets),
    assets,
  };
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function renderSummaryCards(report: BundleReport): string {
  const cards = [
    ['Initial JS (gzip)', report.initialLoadGzipBytes, report.initialLoadBudgetBytes],
    ['Precached JS (gzip)', report.totalPrecachedJsGzipBytes, report.totalPrecachedJsBudgetBytes],
    ['WASM (gzip)', report.wasmGzipBytes, report.wasmBudgetBytes],
  ] as const;
  return cards
    .map(
      ([label, used, cap]) =>
        `<div class="card"><div class="label">${escapeHtml(label)}</div><div class="val">${escapeHtml(formatKb(used))} / ${escapeHtml(formatKb(cap))}</div><div class="sub">${String(used)} B</div></div>`,
    )
    .join('');
}

function renderGroupTreemap(
  group: BundleGroupSummary,
  assets: readonly BundleAssetEntry[],
): string {
  const items = assets.filter((a) => a.group === group.group && a.gzipBytes > 0);
  if (items.length === 0) return '';
  const total = Math.max(1, group.gzipBytes);
  const color = GROUP_COLORS[group.group];
  const cells = items
    .slice(0, 40)
    .map((item) => {
      const pct = Math.max(3, Math.round((item.gzipBytes / total) * 1000) / 10);
      const label = `${escapeHtml(item.name)} (${escapeHtml(formatKb(item.gzipBytes))})`;
      return `<div class="tile" style="flex:${String(Math.max(1, item.gzipBytes))} 1 ${String(pct)}%;border-color:${color}" title="${label}"><span class="name">${escapeHtml(item.name)}</span><span class="size">${escapeHtml(formatKb(item.gzipBytes))}</span></div>`;
    })
    .join('');
  return `<section class="grp"><h2><span class="dot" style="background:${color}"></span>${escapeHtml(group.group)} (${String(group.count)} files · ${escapeHtml(formatKb(group.gzipBytes))})</h2><div class="map">${cells}</div></section>`;
}

function renderAssetRows(assets: readonly BundleAssetEntry[]): string {
  return assets
    .map(
      (a) =>
        `<tr><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.group)}</td><td>${escapeHtml(a.kind)}</td><td class="num">${String(a.gzipBytes)}</td><td class="num">${String(a.rawBytes)}</td></tr>`,
    )
    .join('');
}

/** Renders a self-contained offline HTML treemap report for bundle composition inspection. */
export function renderBundleTreemapHtml(report: BundleReport): string {
  const groupsHtml = report.groups.map((g) => renderGroupTreemap(g, report.assets)).join('');
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>3DAnywhere Bundle Treemap</title><style>',
    'body{margin:0;padding:24px;font:13px/1.45 system-ui,sans-serif;background:#11151c;color:#e5e7eb}',
    'h1{margin:0 0 16px;font-size:20px}h2{margin:20px 0 8px;font-size:14px;display:flex;align-items:center;gap:8px}',
    '.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:20px}',
    '.card{background:#1b222c;border:1px solid #2b3544;border-radius:8px;padding:12px}',
    '.label{color:#9ca3af;font-size:12px}.val{font-size:18px;font-weight:600;margin-top:4px}.sub{color:#6b7280;font-size:11px}',
    '.dot{width:10px;height:10px;border-radius:999px;display:inline-block}',
    '.map{display:flex;flex-wrap:wrap;gap:6px}',
    '.tile{background:#18202a;border:1px solid #334155;border-left-width:4px;border-radius:6px;padding:6px 8px;min-width:120px;box-sizing:border-box;display:flex;justify-content:space-between;gap:8px}',
    '.name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.size{color:#cbd5e1;white-space:nowrap}',
    'table{width:100%;border-collapse:collapse;margin-top:24px;background:#18202a;border:1px solid #2b3544}',
    'th,td{padding:6px 10px;border-bottom:1px solid #253041;text-align:left}th{background:#1e293b}.num{text-align:right;font-variant-numeric:tabular-nums}',
    '</style></head><body>',
    '<h1>3DAnywhere Bundle Treemap Report</h1>',
    `<div class="cards">${renderSummaryCards(report)}</div>`,
    groupsHtml,
    '<table><thead><tr><th>Asset</th><th>Group</th><th>Kind</th><th class="num">Gzip (B)</th><th class="num">Raw (B)</th></tr></thead>',
    `<tbody>${renderAssetRows(report.assets)}</tbody></table>`,
    '</body></html>',
  ].join('');
}

/** Writes `bundle-report.json` and `bundle-treemap.html` from a built `dist/` directory. */
export function writeBundleReport(distDir: string, outDir: string): BundleReport {
  const report = buildBundleReport(distDir);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'bundle-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  writeFileSync(join(outDir, 'bundle-treemap.html'), renderBundleTreemapHtml(report), 'utf8');
  return report;
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('bundle-report.ts') || entry.endsWith('bundle-report.js')) {
  const report = writeBundleReport(join(process.cwd(), 'dist'), join(process.cwd(), 'dist-report'));
  process.stdout.write(
    `bundle-report: initial=${String(report.initialLoadGzipBytes)} B, precached=${String(report.totalPrecachedJsGzipBytes)} B (${String(report.assets.length)} assets)\n`,
  );
}
