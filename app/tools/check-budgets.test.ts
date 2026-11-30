import { describe, expect, it } from 'vitest';
import {
  JS_GZIP_BUDGET_BYTES,
  assertEngineInPrecache,
  assertJsGzipBudget,
  engineAssetNames,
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

  it('requires every WASM and the kernel worker in the service-worker precache', () => {
    const sizes: AssetSize[] = [
      { name: 'main-a1.js', rawBytes: 1, gzipBytes: 1, kind: 'js' },
      { name: 'worker-b2.js', rawBytes: 1, gzipBytes: 1, kind: 'js' },
      { name: 'replicad_single-c3.wasm', rawBytes: 1, gzipBytes: 1, kind: 'wasm' },
      { name: 'planegcs-d4.wasm', rawBytes: 1, gzipBytes: 1, kind: 'wasm' },
    ];
    const engine = engineAssetNames(sizes);
    expect(engine).toEqual(['worker-b2.js', 'replicad_single-c3.wasm', 'planegcs-d4.wasm']);
    const full = engine.map((name) => `{url:"assets/${name}",revision:null}`).join(',');
    expect(() => {
      assertEngineInPrecache(full, engine);
    }).not.toThrow();
    const noOcct = full.replace('"assets/replicad_single-c3.wasm"', '"x"');
    expect(() => {
      assertEngineInPrecache(noOcct, engine);
    }).toThrow(/replicad_single-c3\.wasm/);
    expect(() => {
      assertEngineInPrecache(full, []);
    }).toThrow(/all engine files/);
  });
});
