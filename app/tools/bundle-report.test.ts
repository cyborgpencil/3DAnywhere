import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildBundleReport, renderBundleTreemapHtml } from './bundle-report';

const createdDirs: string[] = [];

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('bundle-report', () => {
  it('classifies dist assets and produces a self-contained HTML treemap without external URLs', () => {
    const root = mkdtempSync(join(tmpdir(), 'bundle-report-test-'));
    createdDirs.push(root);
    const assetsDir = join(root, 'assets');
    mkdirSync(assetsDir, { recursive: true });

    writeFileSync(
      join(root, 'index.html'),
      [
        '<!doctype html><html><head>',
        '<script type="module" src="/assets/main-abc.js"></script>',
        '<link rel="modulepreload" href="/assets/jsx-runtime-def.js">',
        '</head><body></body></html>',
      ].join(''),
    );
    writeFileSync(join(assetsDir, 'main-abc.js'), 'import "./jsx-runtime-def.js"; console.log(1);');
    writeFileSync(join(assetsDir, 'jsx-runtime-def.js'), 'export const jsx = () => null;');
    writeFileSync(join(assetsDir, 'camFeature-ghi.js'), 'export const cam = 1;');
    writeFileSync(join(assetsDir, 'worker-jkl.js'), 'self.postMessage("ok");');
    writeFileSync(join(assetsDir, 'spike-mno.js'), 'console.log("spike");');
    writeFileSync(join(assetsDir, 'testHarness-pqr.js'), 'export const hook = 1;');
    writeFileSync(join(assetsDir, 'planegcs-stu.wasm'), new Uint8Array([0, 97, 115, 109]));
    writeFileSync(join(assetsDir, 'main-abc.css'), 'body{color:#fff}');

    const report = buildBundleReport(root);
    const byName = new Map(report.assets.map((item) => [item.name, item]));

    expect(byName.get('main-abc.js')?.group).toBe('initial');
    expect(byName.get('jsx-runtime-def.js')?.group).toBe('initial');
    expect(byName.get('camFeature-ghi.js')?.group).toBe('lazy');
    expect(byName.get('worker-jkl.js')?.group).toBe('worker');
    expect(byName.get('spike-mno.js')?.group).toBe('excluded');
    expect(byName.get('testHarness-pqr.js')?.group).toBe('excluded');
    expect(byName.get('planegcs-stu.wasm')?.group).toBe('wasm');
    expect(byName.get('main-abc.css')?.group).toBe('other');
    expect(report.initialLoadGzipBytes).toBe(
      (byName.get('main-abc.js')?.gzipBytes ?? 0) +
        (byName.get('jsx-runtime-def.js')?.gzipBytes ?? 0),
    );
    expect(report.totalPrecachedJsGzipBytes).toBe(
      report.initialLoadGzipBytes +
        (byName.get('camFeature-ghi.js')?.gzipBytes ?? 0) +
        (byName.get('worker-jkl.js')?.gzipBytes ?? 0),
    );
    expect(report.wasmGzipBytes).toBe(byName.get('planegcs-stu.wasm')?.gzipBytes ?? 0);

    const html = renderBundleTreemapHtml(report);
    expect(html).toContain('3DAnywhere Bundle Treemap Report');
    expect(html).toContain('main-abc.js');
    expect(html).toContain('camFeature-ghi.js');
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toContain(root);
  });
});
