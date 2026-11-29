import { describe, expect, it } from 'vitest';
import {
  JS_GZIP_BUDGET_BYTES,
  assertJsGzipBudget,
  jsGzipTotal,
  type AssetSize,
} from './check-budgets';

describe('bundle budgets', () => {
  it('sums only JavaScript gzip sizes and rejects a total over the 500 KiB cap', () => {
    const sizes: AssetSize[] = [
      { name: 'main.js', rawBytes: 100, gzipBytes: 40, kind: 'js' },
      { name: 'worker.js', rawBytes: 100, gzipBytes: 30, kind: 'js' },
      { name: 'occt.wasm', rawBytes: 1000, gzipBytes: 800, kind: 'wasm' },
    ];
    expect(jsGzipTotal(sizes)).toBe(70);
    expect(() => {
      assertJsGzipBudget(JS_GZIP_BUDGET_BYTES);
    }).not.toThrow();
    expect(() => {
      assertJsGzipBudget(JS_GZIP_BUDGET_BYTES + 1);
    }).toThrow(/over the/);
  });
});
