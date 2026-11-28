import type { CutFeature, ExtrudeFeature } from '@3da/core';
import { describe, expect, it, vi } from 'vitest';
import { isKernelError } from '../api/types';
import type { KernelProfile2D, KernelProgressEvent } from '../protocol/types';
import { filterActiveFeatures } from '../rebuild/helpers';
import { createFakeKernel } from './fakeKernel';

function makeRectProfile(
  id: string,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  closed = true,
): KernelProfile2D {
  return {
    id,
    closed,
    boundsMm: { minX, minY, maxX, maxY },
    areaMm2: (maxX - minX) * (maxY - minY),
  };
}

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolveFn: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: resolveFn };
}

describe('createFakeKernel', () => {
  it('extrudes closed profiles into deterministic mm bounding boxes and volumes', async () => {
    const kernel = createFakeKernel();
    const profile = makeRectProfile('sketch-1', 0, 0, 20, 10);

    const pos = await kernel.extrude({
      profile,
      distanceMm: 15,
      direction: 'positive',
      featureId: 'ext-1',
    });
    expect(pos.shape.volumeMm3).toBe(3000);
    expect(pos.shape.boundingBoxMm).toEqual({
      min: { x: 0, y: 0, z: 0 },
      max: { x: 20, y: 10, z: 15 },
    });

    const sym = await kernel.extrude({
      profile,
      distanceMm: 10,
      direction: 'symmetric',
    });
    expect(sym.shape.volumeMm3).toBe(2000);
    expect(sym.shape.boundingBoxMm).toEqual({
      min: { x: 0, y: 0, z: -5 },
      max: { x: 20, y: 10, z: 5 },
    });

    await expect(
      kernel.extrude({
        profile: makeRectProfile('open', 0, 0, 10, 10, false),
        distanceMm: 10,
        direction: 'positive',
      }),
    ).rejects.toMatchObject({ code: 'invalid-input' });

    await expect(
      kernel.extrude({
        profile,
        distanceMm: 0,
        direction: 'positive',
      }),
    ).rejects.toMatchObject({ code: 'invalid-input' });

    kernel.dispose();
  });

  it('performs boolean ops and enforces the default and custom volume sanity checks', async () => {
    const kernel = createFakeKernel();
    const base = await kernel.extrude({
      profile: makeRectProfile('p1', 0, 0, 20, 20),
      distanceMm: 10,
      direction: 'positive',
    });
    const overlappingTool = await kernel.extrude({
      profile: makeRectProfile('p2', 5, 5, 15, 15),
      distanceMm: 10,
      direction: 'positive',
    });
    const disjointTool = await kernel.extrude({
      profile: makeRectProfile('p3', 100, 100, 110, 110),
      distanceMm: 10,
      direction: 'positive',
    });

    const cut = await kernel.boolean({
      op: 'cut',
      targetHandleId: base.shape.handleId,
      toolHandleId: overlappingTool.shape.handleId,
    });
    expect(cut.volumeBeforeMm3).toBe(4000);
    expect(cut.volumeAfterMm3).toBe(3000);

    // Non-overlapping cut leaves volume unchanged -> caught by volume sanity check.
    await expect(
      kernel.boolean({
        op: 'cut',
        targetHandleId: base.shape.handleId,
        toolHandleId: disjointTool.shape.handleId,
      }),
    ).rejects.toMatchObject({ code: 'volume-check-failed' });

    const union = await kernel.boolean({
      op: 'union',
      targetHandleId: base.shape.handleId,
      toolHandleId: disjointTool.shape.handleId,
    });
    expect(union.volumeAfterMm3).toBe(5000);

    const checkSpy = vi.fn(() => ({ ok: false as const, reason: 'Custom volume guard failed' }));
    const guarded = createFakeKernel({ volumeSanityCheck: checkSpy });
    await expect(
      guarded.extrude({
        profile: makeRectProfile('p1', 0, 0, 10, 10),
        distanceMm: 5,
        direction: 'positive',
      }),
    ).rejects.toMatchObject({
      code: 'volume-check-failed',
      message: 'Custom volume guard failed',
    });
    expect(checkSpy).toHaveBeenCalledTimes(1);
  });

  it('rebuilds feature lists with caching, suppression, rollback markers, and keep-last-good', async () => {
    const kernel = createFakeKernel();
    const baseSketch = makeRectProfile('sk-base', 0, 0, 20, 20);
    const holeSketch = makeRectProfile('sk-hole', 5, 5, 15, 15);
    const missSketch = makeRectProfile('sk-miss', 50, 50, 60, 60);

    const f1: ExtrudeFeature = {
      id: 'feat-1',
      name: 'Base',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-base',
      profileId: 'sk-base',
      distanceMm: 10,
      direction: 'positive',
    };
    const f2: CutFeature = {
      id: 'feat-2',
      name: 'Pocket',
      suppressed: false,
      kind: 'cut',
      sketchId: 'sk-hole',
      profileId: 'sk-hole',
      distanceMm: 10,
      direction: 'positive',
      targetBodyIds: ['feat-1'],
    };

    const first = await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });
    expect(first.status).toBe('ok');
    expect(first.rolledBackToLastGood).toBe(false);
    expect(first.shapes).toHaveLength(1);
    expect(first.shapes[0]?.volumeMm3).toBe(3000);
    expect(first.featureReports.map((r) => r.cached)).toEqual([false, false]);
    expect(kernel.getLastGoodRebuild()).toEqual(first);

    // Repeating the identical rebuild hits the feature cache.
    const second = await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });
    expect(second.featureReports.map((r) => r.cached)).toEqual([true, true]);

    // Rollback after feat-1 skips feat-2.
    const rolledTo1 = await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
      rollback: { mode: 'after', featureId: 'feat-1' },
    });
    expect(rolledTo1.shapes[0]?.volumeMm3).toBe(4000);
    expect(rolledTo1.featureReports[1]).toMatchObject({ featureId: 'feat-2', skipped: true });

    // Restore full build so last-good is 3000 mm3 again.
    await kernel.rebuild({
      features: [f1, f2],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });

    // Failing rebuild (non-overlapping cut) rolls back to last-good (3000 mm3).
    const badCut: CutFeature = { ...f2, sketchId: 'sk-miss', profileId: 'sk-miss' };
    const failed = await kernel.rebuild({
      features: [f1, badCut],
      profiles: { 'sk-base': baseSketch, 'sk-miss': missSketch },
    });
    expect(failed.status).toBe('rolled-back');
    expect(failed.rolledBackToLastGood).toBe(true);
    expect(failed.error?.code).toBe('volume-check-failed');
    expect(failed.error?.featureId).toBe('feat-2');
    expect(failed.shapes[0]?.volumeMm3).toBe(3000);
    expect(kernel.getLastGoodRebuild()?.shapes[0]?.volumeMm3).toBe(3000);

    // Suppressed cut is skipped cleanly.
    const suppressedCut = await kernel.rebuild({
      features: [f1, { ...f2, suppressed: true }],
      profiles: { 'sk-base': baseSketch, 'sk-hole': holeSketch },
    });
    expect(suppressedCut.status).toBe('ok');
    expect(suppressedCut.shapes[0]?.volumeMm3).toBe(4000);
    expect(suppressedCut.featureReports[1]).toMatchObject({ skipped: true, handleId: null });
  });

  it('keeps preview rebuilds isolated from last-good and supersedes stale previews', async () => {
    const gates = new Map<string, ReturnType<typeof deferred>>();
    const kernel = createFakeKernel({
      beforeExecute: async ({ requestId }) => {
        const g = gates.get(requestId);
        if (g) {
          await g.promise;
        }
      },
    });
    const baseSketch = makeRectProfile('sk-base', 0, 0, 10, 10);
    const commitFeat: ExtrudeFeature = {
      id: 'f1',
      name: 'Commit',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-base',
      profileId: 'sk-base',
      distanceMm: 10,
      direction: 'positive',
    };

    const committed = await kernel.rebuild({
      features: [commitFeat],
      profiles: { 'sk-base': baseSketch },
    });
    expect(committed.shapes[0]?.volumeMm3).toBe(1000);

    gates.set('prev-1', deferred());
    const p1 = kernel.rebuild(
      { features: [{ ...commitFeat, distanceMm: 20 }], profiles: { 'sk-base': baseSketch } },
      { lane: 'preview', requestId: 'prev-1' },
    );
    const p2 = kernel.rebuild(
      { features: [{ ...commitFeat, distanceMm: 30 }], profiles: { 'sk-base': baseSketch } },
      { lane: 'preview', requestId: 'prev-2' },
    );

    gates.get('prev-1')?.resolve();
    await expect(p1).rejects.toMatchObject({ code: 'superseded' });
    const latest = await p2;
    expect(latest.shapes[0]?.volumeMm3).toBe(3000);
    // Preview must not overwrite commit last-good state.
    expect(kernel.getLastGoodRebuild()?.shapes[0]?.volumeMm3).toBe(1000);
  });

  it('supports request cancellation by requestId and AbortSignal', async () => {
    const gates = new Map<string, ReturnType<typeof deferred>>();
    const kernel = createFakeKernel({
      beforeExecute: async ({ requestId }) => {
        const g = gates.get(requestId);
        if (g) {
          await g.promise;
        }
      },
    });
    const profile = makeRectProfile('sk', 0, 0, 10, 10);

    gates.set('ext-cancel', deferred());
    const p1 = kernel.extrude(
      { profile, distanceMm: 10, direction: 'positive' },
      { requestId: 'ext-cancel' },
    );
    expect(kernel.cancel('ext-cancel')).toBe(true);
    gates.get('ext-cancel')?.resolve();
    await expect(p1).rejects.toSatisfy((e) => isKernelError(e) && e.code === 'cancelled');

    const controller = new AbortController();
    gates.set('ext-abort', deferred());
    const p2 = kernel.extrude(
      { profile, distanceMm: 10, direction: 'positive' },
      { requestId: 'ext-abort', signal: controller.signal },
    );
    controller.abort();
    gates.get('ext-abort')?.resolve();
    await expect(p2).rejects.toSatisfy((e) => isKernelError(e) && e.code === 'cancelled');
  });

  it('tessellates shapes and round-trips STEP and STL/3MF exports with progress', async () => {
    const kernel = createFakeKernel();
    const { shape } = await kernel.extrude({
      profile: makeRectProfile('sk', 0, 0, 10, 20),
      distanceMm: 5,
      direction: 'positive',
    });

    const previewMesh = await kernel.tessellate({ handleId: shape.handleId, quality: 'preview' });
    const fineMesh = await kernel.tessellate({ handleId: shape.handleId, quality: 'fine' });
    expect(previewMesh.mesh.triangleCount).toBe(12);
    expect(fineMesh.mesh.triangleCount).toBe(192);
    expect(previewMesh.mesh.positionsMm).toBeInstanceOf(Float32Array);
    expect(previewMesh.mesh.indices).toBeInstanceOf(Uint32Array);
    expect(structuredClone(previewMesh)).toEqual(previewMesh);

    const progressEvents: KernelProgressEvent[] = [];
    const stepExport = await kernel.exportStep(
      { handleIds: [shape.handleId] },
      {
        onProgress: (ev) => {
          progressEvents.push(ev);
        },
      },
    );
    expect(progressEvents.length).toBeGreaterThanOrEqual(2);
    expect(progressEvents[0]?.fraction).toBe(0);
    expect(progressEvents[progressEvents.length - 1]?.fraction).toBe(1);

    const stepImport = await kernel.importStep({ bytes: stepExport.bytes, fileName: 'box.step' });
    expect(stepImport.shapes).toHaveLength(1);
    expect(stepImport.shapes[0]?.volumeMm3).toBe(1000);

    const stl = await kernel.exportMesh({
      handleIds: [shape.handleId],
      format: 'stl',
      quality: 'preview',
    });
    expect(stl.triangleCount).toBe(12);
    expect(stl.bytes.byteLength).toBe(84 + 12 * 50);

    const threemf = await kernel.exportMesh({
      handleIds: [shape.handleId],
      format: '3mf',
      quality: 'preview',
    });
    expect(threemf.triangleCount).toBe(12);
    expect(new TextDecoder().decode(threemf.bytes)).toContain('triangles="12"');

    await expect(kernel.tessellate({ handleId: 'missing' })).rejects.toMatchObject({
      code: 'not-found',
    });
    await expect(kernel.importStep({ bytes: new Uint8Array([1, 2, 3]) })).rejects.toMatchObject({
      code: 'invalid-input',
    });
  });

  it('filters rollback targets cleanly in filterActiveFeatures', () => {
    const f1: ExtrudeFeature = {
      id: 'a',
      name: 'A',
      suppressed: false,
      kind: 'extrude',
      sketchId: 's',
      profileId: null,
      distanceMm: 5,
      direction: 'positive',
    };
    const f2: ExtrudeFeature = { ...f1, id: 'b', name: 'B' };

    expect(filterActiveFeatures([f1, f2], { mode: 'start' })).toEqual({
      active: [],
      skippedAfterRollback: [f1, f2],
    });
    expect(filterActiveFeatures([f1, f2], { mode: 'after', featureId: 'a' })).toEqual({
      active: [f1],
      skippedAfterRollback: [f2],
    });
    expect(filterActiveFeatures([f1, f2], { mode: 'end' })).toEqual({
      active: [f1, f2],
      skippedAfterRollback: [],
    });
  });
});
