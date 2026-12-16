import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  INITIAL_LOAD_GZIP_BUDGET_BYTES,
  TOTAL_JS_GZIP_BUDGET_BYTES,
  assertEngineInPrecache,
  assertSingleOcctEngine,
  assertTestHarnessNotPrecached,
  assertWithinBudget,
  assertWorkersIsolatedFromAppEntry,
  engineAssetNames,
  gzipSumOf,
  htmlEntryNames,
  initialLoadNames,
  isTestHarnessChunk,
  jsGzipTotal,
  staticImportNames,
  wasmTotals,
  type AssetSize,
} from './check-budgets';

describe('bundle budgets', () => {
  it('sums JS-only gzip sizes, checks the cap helper, and requires every WASM + kernel worker in SW precache', () => {
    const sizes: AssetSize[] = [
      { name: 'main.js', rawBytes: 100, gzipBytes: 40, kind: 'js' },
      { name: 'worker.js', rawBytes: 100, gzipBytes: 30, kind: 'js' },
      { name: 'spike-x1.js', rawBytes: 100, gzipBytes: 20, kind: 'js' },
      { name: 'testHarness-t1.js', rawBytes: 100, gzipBytes: 12, kind: 'js' },
      { name: 'occt.wasm', rawBytes: 1000, gzipBytes: 800, kind: 'wasm' },
    ];
    expect(isTestHarnessChunk('testHarness-t1.js')).toBe(true);
    expect(isTestHarnessChunk('main.js')).toBe(false);
    expect(jsGzipTotal(sizes)).toBe(70);
    expect(INITIAL_LOAD_GZIP_BUDGET_BYTES).toBe(768_000);
    expect(TOTAL_JS_GZIP_BUDGET_BYTES).toBe(3_000_000);
    expect(() => {
      assertWithinBudget('x', INITIAL_LOAD_GZIP_BUDGET_BYTES, INITIAL_LOAD_GZIP_BUDGET_BYTES);
    }).not.toThrow();
    expect(() => {
      assertWithinBudget('x', INITIAL_LOAD_GZIP_BUDGET_BYTES + 1, INITIAL_LOAD_GZIP_BUDGET_BYTES);
    }).toThrow(/over the 768000 byte budget/);
    expect(() => {
      assertWithinBudget('x', TOTAL_JS_GZIP_BUDGET_BYTES + 1, TOTAL_JS_GZIP_BUDGET_BYTES);
    }).toThrow(/over the 3000000 byte budget/);

    const swSizes: AssetSize[] = [
      { name: 'main-a1.js', rawBytes: 1, gzipBytes: 1, kind: 'js' },
      { name: 'worker-b2.js', rawBytes: 1, gzipBytes: 1, kind: 'js' },
      { name: 'cncSimulation.worker-e5.js', rawBytes: 1, gzipBytes: 1, kind: 'js' },
      { name: 'replicad_single-c3.wasm', rawBytes: 1, gzipBytes: 1, kind: 'wasm' },
      { name: 'planegcs-d4.wasm', rawBytes: 1, gzipBytes: 1, kind: 'wasm' },
    ];
    const engine = engineAssetNames(swSizes);
    expect(engine).toEqual([
      'worker-b2.js',
      'cncSimulation.worker-e5.js',
      'replicad_single-c3.wasm',
      'planegcs-d4.wasm',
    ]);
    const full = engine.map((name) => `{url:"assets/${name}",revision:null}`).join(',');
    expect(() => {
      assertEngineInPrecache(full, engine);
    }).not.toThrow();
    const noOcct = full.replace('"assets/replicad_single-c3.wasm"', '"x"');
    expect(() => {
      assertEngineInPrecache(noOcct, engine);
    }).toThrow(/replicad_single-c3\.wasm/);
    const noSimWorker = full.replace('"assets/cncSimulation.worker-e5.js"', '"x"');
    expect(() => {
      assertEngineInPrecache(noSimWorker, engine);
    }).toThrow(/cncSimulation\.worker-e5\.js/);
    expect(() => {
      assertEngineInPrecache(full, []);
    }).toThrow(/all engine files/);

    const withHarness: AssetSize[] = [
      ...swSizes,
      { name: 'testHarness-z9.js', rawBytes: 1, gzipBytes: 1, kind: 'js' },
    ];
    expect(() => {
      assertTestHarnessNotPrecached(full, withHarness);
    }).not.toThrow();
    expect(() => {
      assertTestHarnessNotPrecached(full, swSizes);
    }).toThrow(/lazy testHarness-\*\.js chunk/);
    expect(() => {
      assertTestHarnessNotPrecached(`${full},"assets/testHarness-z9.js"`, withHarness);
    }).toThrow(/leaked into sw\.js precache/);
  });
});

describe('initial-load graph', () => {
  const html = `<script type="module" crossorigin src="/assets/main-a.js"></script>
    <link rel="modulepreload" crossorigin href="/assets/src-b.js">
    <link rel="stylesheet" crossorigin href="/assets/main-c.css">
    <script type="module" src="https://cdn.example/other.js"></script>`;

  it('reads the entry script and modulepreload links but not CSS or foreign scripts', () => {
    expect(htmlEntryNames(html)).toEqual(['main-a.js', 'src-b.js']);
  });

  it('follows static imports only and skips dynamic ones', () => {
    expect(staticImportNames('import{a}from"./src-b.js";import"./side-c.js";')).toEqual([
      'src-b.js',
      'side-c.js',
    ]);
    expect(staticImportNames('await import(`./lazy-d.js`);import("./lazy-e.js")')).toEqual([]);
  });

  it('counts the entry graph toward initial load; workers and lazy chunks only toward total', () => {
    const sizes: AssetSize[] = [
      { name: 'main-a.js', rawBytes: 1, gzipBytes: 100, kind: 'js' },
      { name: 'src-b.js', rawBytes: 1, gzipBytes: 50, kind: 'js' },
      { name: 'deep-f.js', rawBytes: 1, gzipBytes: 5, kind: 'js' },
      { name: 'worker-w.js', rawBytes: 1, gzipBytes: 30, kind: 'js' },
      { name: 'cncSimulation.worker-e5.js', rawBytes: 1, gzipBytes: 15, kind: 'js' },
      { name: 'lazy-d.js', rawBytes: 1, gzipBytes: 200, kind: 'js' },
      { name: 'spike-s.js', rawBytes: 1, gzipBytes: 7, kind: 'js' },
    ];
    const sources: Record<string, string> = {
      'main-a.js': 'import{x}from"./src-b.js";const l=()=>import(`./lazy-d.js`);',
      'src-b.js': 'import"./deep-f.js";',
      'deep-f.js': '',
      'worker-w.js': '',
      'cncSimulation.worker-e5.js': '',
      'lazy-d.js': '',
    };
    const initial = initialLoadNames(
      ['main-a.js', 'src-b.js', 'spike-s.js'],
      (name) => sources[name] ?? '',
      sizes,
    );
    expect([...initial].sort()).toEqual(['deep-f.js', 'main-a.js', 'src-b.js']);
    expect(gzipSumOf(sizes, initial)).toBe(155);
    expect(jsGzipTotal(sizes)).toBe(400);
  });

  it('reports the largest raw WASM file and the gzipped WASM total', () => {
    const sizes: AssetSize[] = [
      { name: 'a.wasm', rawBytes: 900, gzipBytes: 300, kind: 'wasm' },
      { name: 'b.wasm', rawBytes: 100, gzipBytes: 60, kind: 'wasm' },
      { name: 'c.js', rawBytes: 5000, gzipBytes: 10, kind: 'js' },
    ];
    expect(wasmTotals(sizes)).toEqual({ maxRaw: 900, gzip: 360 });
    expect(wasmTotals([])).toEqual({ maxRaw: 0, gzip: 0 });
  });

  it('requires a single stock OCCT WASM binary and rejects lean-occt artifacts', () => {
    const tmpDist = mkdtempSync(join(tmpdir(), 'budgets-occt-'));
    try {
      const single: AssetSize[] = [
        { name: 'replicad_single-abc.wasm', rawBytes: 1000, gzipBytes: 500, kind: 'wasm' },
        { name: 'planegcs-def.wasm', rawBytes: 500, gzipBytes: 200, kind: 'wasm' },
      ];
      expect(() => {
        assertSingleOcctEngine(tmpDist, '"assets/replicad_single-abc.wasm"', single);
      }).not.toThrow();

      expect(() => {
        assertSingleOcctEngine(tmpDist, '"assets/replicad_single-abc.wasm"', [
          ...single,
          { name: 'replicad_lean-xyz.wasm', rawBytes: 900, gzipBytes: 400, kind: 'wasm' },
        ]);
      }).toThrow(/Expected exactly 1 OCCT WASM/);

      expect(() => {
        assertSingleOcctEngine(tmpDist, '"lean-occt/replicad_single.wasm"', single);
      }).toThrow(/Duplicate OCCT engine/);

      mkdirSync(join(tmpDist, 'lean-occt'));
      expect(() => {
        assertSingleOcctEngine(tmpDist, '"assets/replicad_single-abc.wasm"', single);
      }).toThrow(/Duplicate OCCT engine/);
    } finally {
      rmSync(tmpDist, { recursive: true, force: true });
    }
  });

  it('ensures shared worker chunks stay isolated from app entry/React/test chunks and all transitive deps are precached', () => {
    const sizes: AssetSize[] = [
      { name: 'bvhPick.worker-a1.js', rawBytes: 100, gzipBytes: 50, kind: 'js' },
      { name: 'worldSolids-b2.js', rawBytes: 100, gzipBytes: 50, kind: 'js' },
      { name: 'main-c3.js', rawBytes: 100, gzipBytes: 50, kind: 'js' },
      { name: 'jsx-runtime-d4.js', rawBytes: 100, gzipBytes: 50, kind: 'js' },
    ];
    const fullSw = '"assets/bvhPick.worker-a1.js","assets/worldSolids-b2.js"';

    expect(() => {
      assertWorkersIsolatedFromAppEntry(
        fullSw,
        (name) => (name === 'bvhPick.worker-a1.js' ? 'import"./worldSolids-b2.js";' : ''),
        sizes,
      );
    }).not.toThrow();

    expect(() => {
      assertWorkersIsolatedFromAppEntry(
        '"assets/bvhPick.worker-a1.js"',
        (name) => (name === 'bvhPick.worker-a1.js' ? 'import"./worldSolids-b2.js";' : ''),
        sizes,
      );
    }).toThrow(/missing from sw\.js precache: worldSolids-b2\.js/);

    expect(() => {
      assertWorkersIsolatedFromAppEntry(
        `${fullSw},"assets/main-c3.js"`,
        (name) => (name === 'bvhPick.worker-a1.js' ? 'import"./main-c3.js";' : ''),
        sizes,
      );
    }).toThrow(/disallowed app chunk main-c3\.js/);

    expect(() => {
      assertWorkersIsolatedFromAppEntry(
        `${fullSw},"assets/jsx-runtime-d4.js"`,
        (name) =>
          name === 'bvhPick.worker-a1.js'
            ? 'import"./worldSolids-b2.js";'
            : name === 'worldSolids-b2.js'
              ? 'import"./jsx-runtime-d4.js";'
              : '',
        sizes,
      );
    }).toThrow(/disallowed app chunk jsx-runtime-d4\.js/);
  });
});
