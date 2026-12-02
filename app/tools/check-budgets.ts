import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Gzipped app JS budget from ARCHITECTURE.md §16 (guess, excluding WASM and source maps). */
export const JS_GZIP_BUDGET_BYTES = 500 * 1024;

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

/** Sums gzipped app JavaScript (no WASM, no source maps, not the spike page's own entry). */
export function jsGzipTotal(sizes: readonly AssetSize[]): number {
  return sizes
    .filter((item) => item.kind === 'js' && !isSpikeEntry(item.name))
    .reduce((sum, item) => sum + item.gzipBytes, 0);
}

/** Throws when gzipped JS exceeds the documented budget. */
export function assertJsGzipBudget(jsGzipBytes: number, budget = JS_GZIP_BUDGET_BYTES): void {
  if (jsGzipBytes > budget) {
    throw new Error(
      `Gzipped JS is ${String(jsGzipBytes)} bytes, over the ${String(budget)} byte budget.`,
    );
  }
}

/** Engine files that must be precached for offline modeling: every WASM and the kernel worker. */
export function engineAssetNames(sizes: readonly AssetSize[]): readonly string[] {
  return sizes
    .filter((item) => item.kind === 'wasm' || /^worker-[^/]+\.js$/.test(item.name))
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

function main(): void {
  const dir = join(process.cwd(), 'dist/assets');
  const sizes = measureAssetSizes(dir);
  const jsGzip = jsGzipTotal(sizes);
  for (const item of sizes) {
    process.stdout.write(`${item.name}  ${item.kind}  gzip=${String(item.gzipBytes)}\n`);
  }
  process.stdout.write(
    `gzipped app JS (no WASM, no spike page entry): ${String(jsGzip)} / ${String(JS_GZIP_BUDGET_BYTES)} bytes\n`,
  );
  assertJsGzipBudget(jsGzip);
  const engine = engineAssetNames(sizes);
  assertEngineInPrecache(readFileSync(join(process.cwd(), 'dist/sw.js'), 'utf8'), engine);
  process.stdout.write(`offline precache covers engine: ${engine.join(', ')}\n`);
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('check-budgets.ts') || entry.endsWith('check-budgets.js')) {
  main();
}
