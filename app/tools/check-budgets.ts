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

/** Sums gzipped JavaScript (no WASM, no source maps). */
export function jsGzipTotal(sizes: readonly AssetSize[]): number {
  return sizes.filter((item) => item.kind === 'js').reduce((sum, item) => sum + item.gzipBytes, 0);
}

/** Throws when gzipped JS exceeds the documented budget. */
export function assertJsGzipBudget(jsGzipBytes: number, budget = JS_GZIP_BUDGET_BYTES): void {
  if (jsGzipBytes > budget) {
    throw new Error(
      `Gzipped JS is ${String(jsGzipBytes)} bytes, over the ${String(budget)} byte budget.`,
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
    `gzipped JS (no WASM): ${String(jsGzip)} / ${String(JS_GZIP_BUDGET_BYTES)} bytes\n`,
  );
  assertJsGzipBudget(jsGzip);
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('check-budgets.ts') || entry.endsWith('check-budgets.js')) {
  main();
}
