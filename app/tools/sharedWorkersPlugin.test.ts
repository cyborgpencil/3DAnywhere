import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  SHARED_MODULE_WORKERS,
  normalizeWorkerPath,
  rewriteSharedWorkerUrls,
  sharedModuleWorkersPlugin,
} from './sharedWorkersPlugin';

describe('sharedModuleWorkersPlugin', () => {
  it('rewrites single-line and multiline registered Worker URLs while leaving unregistered workers untouched', () => {
    const bvhEntry = SHARED_MODULE_WORKERS.find((w) => w.name === 'bvhPick.worker');
    const camEntry = SHARED_MODULE_WORKERS.find((w) => w.name === 'camEngine.worker');
    const traceEntry = SHARED_MODULE_WORKERS.find((w) => w.name === 'traceImage.worker');
    if (!bvhEntry || !camEntry || !traceEntry) {
      throw new Error('Expected core worker entries in SHARED_MODULE_WORKERS');
    }

    const refMap = new Map<string, string>([
      [normalizeWorkerPath(bvhEntry.entry), 'refBvh1'],
      [normalizeWorkerPath(camEntry.entry), 'refCam2'],
      [normalizeWorkerPath(traceEntry.entry), 'refTrace3'],
    ]);

    const bvhCaller = resolve(bvhEntry.entry, '../bvhWorkerClient.ts');
    const singleLine = `const w = new Worker(new URL('./bvhPick.worker.ts', import.meta.url), { type: 'module' });`;
    expect(rewriteSharedWorkerUrls(singleLine, bvhCaller, refMap)).toBe(
      `const w = new Worker(import.meta.ROLLUP_FILE_URL_refBvh1, { type: 'module' });`,
    );

    const camCaller = resolve(camEntry.entry, '../../../../app/src/cam/camFeature.ts');
    const multilineAndMulti = `
export function makeCam() {
  return new Worker(
    new URL('../../../features/cam-mode/src/camEngine.worker.ts', import.meta.url),
    { type: 'module' },
  );
}
export function makeOther() {
  return new Worker(new URL('../occt-worker/worker.ts', import.meta.url), { type: 'module' });
}`;
    const rewrittenCam = rewriteSharedWorkerUrls(multilineAndMulti, camCaller, refMap);
    expect(rewrittenCam).toContain(
      `return new Worker(import.meta.ROLLUP_FILE_URL_refCam2,\n    { type: 'module' },`,
    );
    expect(rewrittenCam).toContain(`new URL('../occt-worker/worker.ts', import.meta.url)`);

    const traceCaller = resolve(
      traceEntry.entry,
      '../../../../../app/src/svgMode/traceSessionHelpers.ts',
    );
    const trailingComma = `const w = new Worker(\n  new URL(\n    '../../../features/svg-mode/src/trace/traceImage.worker.ts',\n    import.meta.url,\n  ),\n  { type: 'module' },\n);`;
    expect(rewriteSharedWorkerUrls(trailingComma, traceCaller, refMap)).toBe(
      `const w = new Worker(import.meta.ROLLUP_FILE_URL_refTrace3,\n  { type: 'module' },\n);`,
    );

    const unregistered = `new Worker(new URL('./imageDecode.worker.ts', import.meta.url), { type: 'module' })`;
    expect(rewriteSharedWorkerUrls(unregistered, bvhCaller, refMap)).toBeNull();
  });

  it('emits chunk entries on buildStart and transforms matching callers', () => {
    const entries = SHARED_MODULE_WORKERS.slice(0, 2);
    const plugin = sharedModuleWorkersPlugin(entries);
    const emitFile = vi.fn(({ name }: { name: string }) => `ref_${name}`);
    const buildStart = plugin.buildStart as unknown as (this: {
      emitFile: typeof emitFile;
    }) => void;
    buildStart.call({ emitFile });

    expect(emitFile).toHaveBeenCalledTimes(2);
    const first = entries[0];
    expect(emitFile).toHaveBeenCalledWith({
      type: 'chunk',
      id: first.entry,
      name: first.name,
    });

    const callerPath = resolve(first.entry, '../bvhWorkerClient.ts');
    const transform = plugin.transform as unknown as (
      code: string,
      id: string,
    ) => { code: string; map: null } | null;
    const result = transform(
      `export const w = () => new Worker(new URL('./bvhPick.worker.ts', import.meta.url), { type: 'module' });`,
      callerPath,
    );
    expect(result).toEqual({
      code: `export const w = () => new Worker(import.meta.ROLLUP_FILE_URL_ref_bvhPick.worker, { type: 'module' });`,
      map: null,
    });
    expect(transform(`export const plain = 1;`, callerPath)).toBeNull();
  });
});
