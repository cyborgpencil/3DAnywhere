import { gzipSync } from 'node:zlib';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Initial-load gzipped JS cap from ARCHITECTURE.md §16: the entry chunk and every chunk it imports
 * statically (750 KiB = 768,000 B; raised from 512,000 B on 2026-12-16 with owner approval as the
 * app grows while non-startup modules stay behind dynamic imports). The kernel worker script counts
 * toward the total only: it starts on the first Part-mode entry or kernel use (owner-approved 2026-12-04).
 */
export const INITIAL_LOAD_GZIP_BUDGET_BYTES = 750 * 1024;

/** Total precached gzipped JS cap from ARCHITECTURE.md §16 (3,000,000 B; raised from 1,850,000 B on 2026-12-16 with owner approval while keeping all lazy chunks precached for offline use; no WASM, no source maps). */
export const TOTAL_JS_GZIP_BUDGET_BYTES = 3_000_000;

/** One WASM file stays under 24 MiB raw (ARCHITECTURE.md §16, hosting rule). */
export const WASM_RAW_BUDGET_BYTES = 24 * 1024 * 1024;

/** All WASM together stays under 12 MB gzipped (ARCHITECTURE.md §16, guess). */
export const WASM_GZIP_BUDGET_BYTES = 12_000_000;

export type AssetSize = {
  readonly name: string;
  readonly rawBytes: number;
  readonly gzipBytes: number;
  readonly kind: 'js' | 'wasm' | 'other';
};

/** Collects raw and gzip sizes for files under a built assets directory. */
export function measureAssetSizes(dir: string): readonly AssetSize[] {
  const sizes: AssetSize[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (!statSync(full).isFile() || name.endsWith('.map')) {
      continue;
    }
    const data = readFileSync(full);
    const kind = name.endsWith('.wasm') ? 'wasm' : name.endsWith('.js') ? 'js' : 'other';
    sizes.push({ name, rawBytes: data.byteLength, gzipBytes: gzipSync(data).byteLength, kind });
  }
  return sizes;
}

/** The Phase 0 spike page entry (`spike.html`, diagnostics only); the app never loads it. */
export function isSpikeEntry(name: string): boolean {
  return /^spike-[^/]+\.js$/.test(name);
}

/** Lazy URL-flagged test harness chunk (`?3da-test=1`); never precached or loaded for normal visitors. */
export function isTestHarnessChunk(name: string): boolean {
  return /^testHarness-[^/]+\.js$/.test(name);
}

/** Sums precached gzipped app JavaScript (no WASM, no source maps, no spike entry, no lazy `?3da-test=1` hook). */
export function jsGzipTotal(sizes: readonly AssetSize[]): number {
  return sizes
    .filter(
      (item) => item.kind === 'js' && !isSpikeEntry(item.name) && !isTestHarnessChunk(item.name),
    )
    .reduce((sum, item) => sum + item.gzipBytes, 0);
}

/** Throws when `bytes` exceeds `budget`; `label` names the figure in the message. */
export function assertWithinBudget(label: string, bytes: number, budget: number): void {
  if (bytes > budget) {
    throw new Error(`${label} is ${String(bytes)} bytes, over the ${String(budget)} byte budget.`);
  }
}

/** The files the page loads up front: the entry script and modulepreload links in `index.html`. */
export function htmlEntryNames(html: string): readonly string[] {
  const names = new Set<string>();
  const tags = html.match(/<(?:script|link)\b[^>]*>/g) ?? [];
  for (const tag of tags) {
    const isScript = tag.startsWith('<script') && /\btype="module"/.test(tag);
    const isPreload = /\brel="modulepreload"/.test(tag);
    const ref = /\b(?:src|href)="[^"]*\/assets\/([^"/]+\.js)"/.exec(tag);
    if ((isScript || isPreload) && ref?.[1] !== undefined) {
      names.add(ref[1]);
    }
  }
  return [...names];
}

/** Chunks a JS file imports statically (`import "./x.js"`, `from "./x.js"`); dynamic imports are skipped. */
export function staticImportNames(source: string): readonly string[] {
  const pattern = /(?:\bfrom|\bimport)\s*["'`]\.\/([^"'`/]+\.js)["'`]/g;
  return [...new Set([...source.matchAll(pattern)].map((match) => match[1]))];
}

/** Initial-load JS names: HTML entries and their static import closure (the kernel worker starts on first use). */
export function initialLoadNames(
  htmlEntries: readonly string[],
  readSource: (name: string) => string,
  sizes: readonly AssetSize[],
): ReadonlySet<string> {
  const known = new Set(sizes.map((item) => item.name));
  const seen = new Set<string>();
  const queue = [...htmlEntries];
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) {
    if (seen.has(name) || !known.has(name) || isSpikeEntry(name)) {
      continue;
    }
    seen.add(name);
    queue.push(...staticImportNames(readSource(name)));
  }
  return seen;
}

/** Sums gzipped bytes of the named JS files. */
export function gzipSumOf(sizes: readonly AssetSize[], names: ReadonlySet<string>): number {
  return sizes
    .filter((item) => names.has(item.name))
    .reduce((sum, item) => sum + item.gzipBytes, 0);
}

/** Largest raw WASM file size and the gzipped total of all WASM files. */
export function wasmTotals(sizes: readonly AssetSize[]): { maxRaw: number; gzip: number } {
  const wasm = sizes.filter((item) => item.kind === 'wasm');
  return {
    maxRaw: Math.max(0, ...wasm.map((item) => item.rawBytes)),
    gzip: wasm.reduce((sum, item) => sum + item.gzipBytes, 0),
  };
}

/** Built worker scripts (kernel `worker-*.js` and dedicated feature `*.worker-*.js` workers). */
export function isWorkerAsset(name: string): boolean {
  return /^(?:worker|[^/]+\.worker)-[^/]+\.js$/.test(name);
}

/** Engine and worker files that must be precached for offline modeling and simulation: every WASM and worker script. */
export function engineAssetNames(sizes: readonly AssetSize[]): readonly string[] {
  return sizes
    .filter((item) => item.kind === 'wasm' || isWorkerAsset(item.name))
    .map((item) => item.name);
}

/** Throws when an engine file is missing from the generated service worker's precache list. */
export function assertEngineInPrecache(swSource: string, engineNames: readonly string[]): void {
  const missing = engineNames.filter((name) => !swSource.includes(`"assets/${name}"`));
  if (engineNames.length === 0 || missing.length > 0) {
    throw new Error(
      `Offline engine not precached: missing ${missing.join(', ') || 'all engine files'} in sw.js.`,
    );
  }
}

/** Throws when a lazy `?3da-test=1` test-hook chunk is missing or leaks into `sw.js` precache. */
export function assertTestHarnessNotPrecached(swSource: string, sizes: readonly AssetSize[]): void {
  const harnessChunks = sizes.filter((item) => item.kind === 'js' && isTestHarnessChunk(item.name));
  if (harnessChunks.length === 0) {
    throw new Error('Expected a lazy testHarness-*.js chunk in dist/assets, found none.');
  }
  const leaked = harnessChunks.filter((item) => swSource.includes(`"assets/${item.name}"`));
  if (leaked.length > 0) {
    throw new Error(
      `Test harness chunk leaked into sw.js precache: ${leaked.map((item) => item.name).join(', ')}.`,
    );
  }
}

/** Fails if a second/duplicate OCCT build (such as legacy lean-occt) leaks into dist or sw.js. */
export function assertSingleOcctEngine(
  distDir: string,
  swSource: string,
  sizes: readonly AssetSize[],
): void {
  if (existsSync(join(distDir, 'lean-occt')) || swSource.includes('lean-occt')) {
    throw new Error(
      'Duplicate OCCT engine found in dist or sw.js precache (expected single stock OCCT build).',
    );
  }
  const occtWasms = sizes.filter(
    (item) => item.kind === 'wasm' && /(?:replicad|occt)/i.test(item.name),
  );
  if (occtWasms.length !== 1) {
    throw new Error(
      `Expected exactly 1 OCCT WASM binary in dist/assets, found ${String(occtWasms.length)} (${occtWasms.map((item) => item.name).join(', ') || 'none'}).`,
    );
  }
}

const DISALLOWED_WORKER_IMPORT_RE = /^(?:main|jsx-runtime|spike|testHarness)-[^/]+\.js$/;

/** Ensures emitted worker chunks do not statically pull app-entry/React/test chunks and that every worker dependency is precached. */
export function assertWorkersIsolatedFromAppEntry(
  swSource: string,
  readSource: (name: string) => string,
  sizes: readonly AssetSize[],
): void {
  const knownJs = new Set(sizes.filter((item) => item.kind === 'js').map((item) => item.name));
  const workers = [...knownJs].filter((name) => isWorkerAsset(name));
  for (const workerName of workers) {
    const visited = new Set<string>([workerName]);
    const queue = [workerName];
    for (let current = queue.pop(); current !== undefined; current = queue.pop()) {
      if (!swSource.includes(`"assets/${current}"`)) {
        throw new Error(
          `Worker dependency missing from sw.js precache: ${current} (required by ${workerName}).`,
        );
      }
      for (const dep of staticImportNames(readSource(current))) {
        if (DISALLOWED_WORKER_IMPORT_RE.test(dep)) {
          throw new Error(
            `Worker chunk ${workerName} statically imports disallowed app chunk ${dep} (via ${current}).`,
          );
        }
        if (knownJs.has(dep) && !visited.has(dep)) {
          visited.add(dep);
          queue.push(dep);
        }
      }
    }
  }
}

function main(): void {
  const dist = join(process.cwd(), 'dist');
  const dir = join(dist, 'assets');
  const sizes = measureAssetSizes(dir);
  for (const item of sizes) {
    process.stdout.write(`${item.name}  ${item.kind}  gzip=${String(item.gzipBytes)}\n`);
  }
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const initial = initialLoadNames(
    htmlEntryNames(html),
    (name) => readFileSync(join(dir, name), 'utf8'),
    sizes,
  );
  const initialGzip = gzipSumOf(sizes, initial);
  const totalGzip = jsGzipTotal(sizes);
  const wasm = wasmTotals(sizes);
  process.stdout.write(
    `initial-load gzipped JS (entry graph; kernel worker starts on first use): ${String(initialGzip)} / ${String(INITIAL_LOAD_GZIP_BUDGET_BYTES)} bytes\n` +
      `total precached gzipped JS (no WASM, no spike page entry): ${String(totalGzip)} / ${String(TOTAL_JS_GZIP_BUDGET_BYTES)} bytes\n` +
      `WASM: largest ${String(wasm.maxRaw)} / ${String(WASM_RAW_BUDGET_BYTES)} raw bytes, total ${String(wasm.gzip)} / ${String(WASM_GZIP_BUDGET_BYTES)} gzipped bytes\n`,
  );
  assertWithinBudget('Initial-load gzipped JS', initialGzip, INITIAL_LOAD_GZIP_BUDGET_BYTES);
  assertWithinBudget('Total precached gzipped JS', totalGzip, TOTAL_JS_GZIP_BUDGET_BYTES);
  assertWithinBudget('Largest WASM file (raw)', wasm.maxRaw, WASM_RAW_BUDGET_BYTES);
  assertWithinBudget('Total gzipped WASM', wasm.gzip, WASM_GZIP_BUDGET_BYTES);
  const engine = engineAssetNames(sizes);
  const swSource = readFileSync(join(dist, 'sw.js'), 'utf8');
  assertEngineInPrecache(swSource, engine);
  assertSingleOcctEngine(dist, swSource, sizes);
  assertTestHarnessNotPrecached(swSource, sizes);
  assertWorkersIsolatedFromAppEntry(
    swSource,
    (name) => readFileSync(join(dir, name), 'utf8'),
    sizes,
  );
  process.stdout.write(`offline precache covers engine: ${engine.join(', ')}\n`);
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('check-budgets.ts') || entry.endsWith('check-budgets.js')) {
  main();
}
