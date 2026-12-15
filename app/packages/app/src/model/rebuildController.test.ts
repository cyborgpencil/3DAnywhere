import {
  addFeatureCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  getComponentNode,
  suppressFeatureCommand,
  removeFeatureCommand,
  updateFeatureCommand,
  updateSketchCircleCommand,
  updateSketchPointCommand,
  type IdGenerator,
} from '@3da/core';
import { createFakeKernel } from '@3da/kernel';
import { describe, expect, it, vi } from 'vitest';
import { getSketchKernelProfiles } from './buildKernelProfiles';
import { createRebuildController } from './rebuildController';
import { rebuildSignature, shouldAutoRebuild } from './rebuildSignature';

function seqIds(): IdGenerator {
  let n = 0;
  return () => {
    n += 1;
    return `id-${String(n)}`;
  };
}

function seedRectSketch() {
  const store = createDocumentStore(createDocument({ name: 'Part.3da', idGenerator: seqIds() }));
  const doc0 = store.getDocument();
  const planeId = findBasePlaneId(doc0, 'XY');
  if (!planeId) throw new Error('missing XY');
  const sketchId = 'sk-rect';
  store.dispatch(createSketchCommand({ id: sketchId, planeId }));
  const pts = [
    { id: 'p0', x: 0, y: 0 },
    { id: 'p1', x: 60, y: 0 },
    { id: 'p2', x: 60, y: 40 },
    { id: 'p3', x: 0, y: 40 },
  ];
  for (const p of pts) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id: p.id,
        kind: 'point',
        xMm: p.x,
        yMm: p.y,
        construction: false,
      }),
    );
  }
  const pairs: Array<[string, string, string]> = [
    ['l0', 'p0', 'p1'],
    ['l1', 'p1', 'p2'],
    ['l2', 'p2', 'p3'],
    ['l3', 'p3', 'p0'],
  ];
  for (const [id, a, b] of pairs) {
    store.dispatch(
      addSketchEntityCommand(sketchId, {
        id,
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    );
  }
  return { store, sketchId, componentId: store.getDocument().activeComponentId };
}

describe('kernel profiles, rebuildController, and rebuildSignature', () => {
  it('rebuilds/clears/cancels previews and updates signatures & auto-rebuild guards', async () => {
    const { store, sketchId, componentId } = seedRectSketch();
    const profiles = getSketchKernelProfiles(store.getDocument(), sketchId);
    const combined = profiles[sketchId];
    expect(combined?.closed).toBe(true);
    expect(combined?.areaMm2).toBeCloseTo(2400, 3);
    expect((combined?.loopsMm ?? []).length).toBeGreaterThan(0);

    store.dispatch(
      addFeatureCommand(componentId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );

    const kernel = createFakeKernel();
    const controller = createRebuildController(store, kernel);
    const first = await controller.rebuild();
    expect(first.status).toBe('ok');
    expect(first.rolledBackToLastGood).toBe(false);
    expect(controller.getMeshes().length).toBe(1);
    expect(first.shapes[0]?.volumeMm3).toBeCloseTo(24000, 3);

    store.dispatch(updateFeatureCommand(componentId, 'ex-1', { distanceMm: 20 }));
    const second = await controller.rebuild();
    expect(second.shapes[0]?.volumeMm3).toBeCloseTo(48000, 3);
    expect(second.shapes[0]?.boundingBoxMm.min).toEqual({ x: 0, y: 0, z: 0 });
    expect(second.shapes[0]?.boundingBoxMm.max).toEqual({ x: 60, y: 40, z: 20 });

    // MoveFeature translates target solid while preserving volume and originating featureId.
    const beforeMoveSig = rebuildSignature(store.getDocument());
    store.dispatch(
      addFeatureCommand(componentId, {
        id: 'mv-1',
        name: 'Move 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['ex-1'],
        deltaMm: { x: 20, y: -10, z: 5 },
      }),
    );
    const afterAddMoveSig = rebuildSignature(store.getDocument());
    expect(afterAddMoveSig).not.toBe(beforeMoveSig);
    const moved = await controller.rebuild();
    expect(moved.shapes).toHaveLength(1);
    expect(moved.shapes[0]?.featureId).toBe('ex-1');
    expect(moved.shapes[0]?.volumeMm3).toBeCloseTo(48000, 3);
    expect(moved.shapes[0]?.boundingBoxMm.min).toEqual({ x: 20, y: -10, z: 5 });
    expect(moved.shapes[0]?.boundingBoxMm.max).toEqual({ x: 80, y: 30, z: 25 });

    // Suppressing MoveFeature restores original solid bounds.
    store.dispatch(suppressFeatureCommand(componentId, 'mv-1', true));
    const moveSuppressed = await controller.rebuild();
    expect(moveSuppressed.shapes[0]?.boundingBoxMm.min).toEqual({ x: 0, y: 0, z: 0 });
    expect(moveSuppressed.shapes[0]?.boundingBoxMm.max).toEqual({ x: 60, y: 40, z: 20 });

    store.dispatch(suppressFeatureCommand(componentId, 'ex-1', true));
    const suppressed = await controller.rebuild();
    expect(suppressed.shapes).toHaveLength(0);
    expect(getComponentNode(store.getDocument(), componentId)?.features[0]?.suppressed).toBe(true);
    controller.dispose();

    // Removing last feature clears meshes
    const rm = seedRectSketch();
    rm.store.dispatch(
      addFeatureCommand(rm.componentId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId: rm.sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );
    const rmCtrl = createRebuildController(rm.store, createFakeKernel());
    await rmCtrl.rebuild();
    expect(rmCtrl.getMeshes()).toHaveLength(1);
    rm.store.dispatch(removeFeatureCommand(rm.componentId, 'ex-1'));
    const cleared = await rmCtrl.rebuild();
    expect(cleared.shapes).toHaveLength(0);
    expect(rmCtrl.getMeshes()).toHaveLength(0);
    rm.store.undo();
    const restoredAfterDelete = await rmCtrl.rebuild();
    expect(restoredAfterDelete.shapes).toHaveLength(1);
    expect(rmCtrl.getMeshes()).toHaveLength(1);
    rmCtrl.dispose();

    // clearPreview cancels an in-flight preview
    const prev = seedRectSketch();
    const prevCtrl = createRebuildController(prev.store, createFakeKernel());
    const pending = prevCtrl.preview([
      {
        id: 'ex-prev',
        name: 'Preview',
        suppressed: false,
        kind: 'extrude',
        sketchId: prev.sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      },
    ]);
    prevCtrl.clearPreview();
    await pending;
    expect(prevCtrl.getPreviewMeshes()).toBeNull();
    prevCtrl.dispose();

    // rebuildSignature & shouldAutoRebuild
    const sig = seedRectSketch();
    sig.store.dispatch(
      addSketchEntityCommand(sig.sketchId, {
        id: 'c0',
        kind: 'circle',
        centerPointId: 'p0',
        diameterMm: 4,
        construction: true,
      }),
    );
    const baseSig = rebuildSignature(sig.store.getDocument());
    expect(rebuildSignature(sig.store.getDocument())).toBe(baseSig);

    sig.store.dispatch(updateSketchPointCommand(sig.sketchId, 'p1', 80, 0));
    const afterMoveSig = rebuildSignature(sig.store.getDocument());
    expect(afterMoveSig).not.toBe(baseSig);

    sig.store.dispatch(updateSketchCircleCommand(sig.sketchId, 'c0', 8));
    expect(rebuildSignature(sig.store.getDocument())).not.toBe(afterMoveSig);

    expect(
      shouldAutoRebuild({ signature: 'a', featureCount: 1 }, { signature: 'a', featureCount: 1 }),
    ).toBe(false);
    expect(
      shouldAutoRebuild({ signature: 'a', featureCount: 1 }, { signature: 'b', featureCount: 1 }),
    ).toBe(true);
    expect(
      shouldAutoRebuild({ signature: 'a', featureCount: 1 }, { signature: 'b', featureCount: 0 }),
    ).toBe(true);
    expect(
      shouldAutoRebuild({ signature: '', featureCount: 0 }, { signature: 'b', featureCount: 0 }),
    ).toBe(false);

    // 30 x 20 rect with a 10 mm circle at the centre: 1 loop, 1 hole, exact net area ~521.46 mm2
    const holedStore = createDocumentStore(
      createDocument({ name: 'Holed.3da', idGenerator: seqIds() }),
    );
    const holedPlaneId = findBasePlaneId(holedStore.getDocument(), 'XY');
    if (!holedPlaneId) throw new Error('missing XY');
    const holedSketchId = 'sk-holed';
    holedStore.dispatch(createSketchCommand({ id: holedSketchId, planeId: holedPlaneId }));
    const holedPts = [
      { id: 'hp0', x: 0, y: 0 },
      { id: 'hp1', x: 30, y: 0 },
      { id: 'hp2', x: 30, y: 20 },
      { id: 'hp3', x: 0, y: 20 },
      { id: 'hc0', x: 15, y: 10 },
    ];
    for (const p of holedPts) {
      holedStore.dispatch(
        addSketchEntityCommand(holedSketchId, {
          id: p.id,
          kind: 'point',
          xMm: p.x,
          yMm: p.y,
          construction: false,
        }),
      );
    }
    const holedEdges: Array<[string, string, string]> = [
      ['hl0', 'hp0', 'hp1'],
      ['hl1', 'hp1', 'hp2'],
      ['hl2', 'hp2', 'hp3'],
      ['hl3', 'hp3', 'hp0'],
    ];
    for (const [id, a, b] of holedEdges) {
      holedStore.dispatch(
        addSketchEntityCommand(holedSketchId, {
          id,
          kind: 'line',
          startPointId: a,
          endPointId: b,
          construction: false,
        }),
      );
    }
    holedStore.dispatch(
      addSketchEntityCommand(holedSketchId, {
        id: 'hcir',
        kind: 'circle',
        centerPointId: 'hc0',
        diameterMm: 10,
        construction: false,
      }),
    );
    const holedProfiles = getSketchKernelProfiles(holedStore.getDocument(), holedSketchId);
    const holedCombined = holedProfiles[holedSketchId];
    expect(holedCombined?.closed).toBe(true);
    expect(holedCombined?.loopsMm).toHaveLength(1);
    expect(holedCombined?.loopsMm?.[0]?.startMm).toBeDefined();
    expect(holedCombined?.loopsMm?.[0]?.segmentsMm).toHaveLength(4);
    expect(holedCombined?.loopsMm?.[0]?.holesMm).toHaveLength(1);
    const holeLoop = holedCombined?.loopsMm?.[0]?.holesMm?.[0];
    expect(holeLoop && !Array.isArray(holeLoop) && 'pointsMm' in holeLoop).toBe(true);
    if (holeLoop && !Array.isArray(holeLoop) && 'pointsMm' in holeLoop) {
      expect(holeLoop.pointsMm).toHaveLength(24);
      expect(holeLoop.segmentsMm).toEqual([
        { kind: 'circle', centerMm: { x: 15, y: 10 }, radiusMm: 5 },
      ]);
    }
    expect(holedCombined?.areaMm2).toBeCloseTo(600 - Math.PI * 25, 2);

    holedStore.dispatch(
      addFeatureCommand(holedStore.getDocument().activeComponentId, {
        id: 'ex-holed',
        name: 'Extrude Holed',
        suppressed: false,
        kind: 'extrude',
        sketchId: holedSketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );
    const holedCtrl = createRebuildController(holedStore, createFakeKernel());
    const holedRebuild = await holedCtrl.rebuild();
    expect(holedRebuild.shapes[0]?.volumeMm3).toBeCloseTo((600 - Math.PI * 25) * 10, 1);
    expect(holedRebuild.shapes[0]?.faceCount).toBe(7);
    holedCtrl.dispose();
  });

  it('toolPreview stores meshes and clearPreview clears both preview slots', async () => {
    const { store, sketchId } = seedRectSketch();
    const ctrl = createRebuildController(store, createFakeKernel());
    const toolFeat = {
      id: 'preview-tool',
      name: 'Preview Tool',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId,
      profileId: null,
      distanceMm: 15,
      direction: 'positive' as const,
    };
    const meshes = await ctrl.toolPreview([toolFeat]);
    expect(meshes).toHaveLength(1);
    expect(ctrl.getToolPreviewMeshes()).toHaveLength(1);
    expect(ctrl.getPreviewMeshes()).toBeNull();
    ctrl.clearPreview();
    expect(ctrl.getToolPreviewMeshes()).toBeNull();
    expect(ctrl.getPreviewMeshes()).toBeNull();
    ctrl.dispose();
  });

  it('drops stale toolPreview results when a newer toolPreview or clearPreview happens in-flight', async () => {
    const { store, sketchId } = seedRectSketch();
    const baseKernel = createFakeKernel();
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let rebuildCount = 0;
    const gatedKernel: typeof baseKernel = {
      ...baseKernel,
      rebuild: async (req, opts) => {
        rebuildCount += 1;
        if (rebuildCount === 1) {
          await firstGate;
        }
        return baseKernel.rebuild(req, opts);
      },
    };
    const ctrl = createRebuildController(store, gatedKernel);
    const feat = (distanceMm: number) => ({
      id: 'preview-tool',
      name: 'Preview Tool',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId,
      profileId: null,
      distanceMm,
      direction: 'positive' as const,
    });
    const notifications: number[] = [];
    ctrl.subscribe(() => {
      notifications.push(ctrl.getToolPreviewMeshes()?.length ?? -1);
    });
    const firstCall = ctrl.toolPreview([feat(10)]);
    // Yield a microtask so firstCall enters gatedKernel.rebuild and awaits firstGate.
    await Promise.resolve();
    const secondCall = ctrl.toolPreview([feat(25)]);
    releaseFirst();
    await Promise.all([firstCall, secondCall]);
    expect(notifications).toEqual([1]);
    const finalMeshes = ctrl.getToolPreviewMeshes();
    expect(finalMeshes).toHaveLength(1);
    const maxZ = Math.max(
      ...Array.from(finalMeshes?.[0]?.mesh.positionsMm ?? []).filter((_, i) => i % 3 === 2),
    );
    expect(maxZ).toBeCloseTo(25, 3);

    // clearPreview while an in-flight toolPreview is pending drops its result
    rebuildCount = 0;
    let releaseClearGate!: () => void;
    const clearGate = new Promise<void>((resolve) => {
      releaseClearGate = resolve;
    });
    const gatedClearKernel: typeof baseKernel = {
      ...baseKernel,
      rebuild: async (req, opts) => {
        rebuildCount += 1;
        if (rebuildCount === 1) await clearGate;
        return baseKernel.rebuild(req, opts);
      },
    };
    const clearCtrl = createRebuildController(store, gatedClearKernel);
    const pendingTool = clearCtrl.toolPreview([feat(30)]);
    await Promise.resolve();
    clearCtrl.clearPreview();
    releaseClearGate();
    await pendingTool;
    expect(clearCtrl.getToolPreviewMeshes()).toBeNull();
    clearCtrl.dispose();
    ctrl.dispose();
  });

  it('preview and toolPreview do not cancel each other when called together', async () => {
    const { store, sketchId } = seedRectSketch();
    const ctrl = createRebuildController(store, createFakeKernel());
    const previewFeat = {
      id: 'preview-extrude',
      name: 'Preview',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId,
      profileId: null,
      distanceMm: 10,
      direction: 'positive' as const,
    };
    const toolFeat = {
      id: 'preview-tool',
      name: 'Preview Tool',
      suppressed: false,
      kind: 'extrude' as const,
      sketchId,
      profileId: null,
      distanceMm: 22,
      direction: 'positive' as const,
    };
    const [prevMeshes, toolMeshes] = await Promise.all([
      ctrl.preview([previewFeat]),
      ctrl.toolPreview([toolFeat]),
    ]);
    expect(prevMeshes).toHaveLength(1);
    expect(toolMeshes).toHaveLength(1);
    expect(ctrl.getPreviewMeshes()).toHaveLength(1);
    expect(ctrl.getToolPreviewMeshes()).toHaveLength(1);
    const maxZ = (meshes: typeof prevMeshes) =>
      Math.max(...Array.from(meshes[0]?.mesh.positionsMm ?? []).filter((_, i) => i % 3 === 2));
    expect(maxZ(prevMeshes)).toBeCloseTo(10, 3);
    expect(maxZ(toolMeshes)).toBeCloseTo(22, 3);
    ctrl.clearPreview();
    expect(ctrl.getPreviewMeshes()).toBeNull();
    expect(ctrl.getToolPreviewMeshes()).toBeNull();
    ctrl.dispose();
  });

  it('batches uncached tessellations in a single call and reuses cached meshes on unchanged rebuilds', async () => {
    const { store, sketchId, componentId } = seedRectSketch();
    const kernel = createFakeKernel();
    const batchSpy = vi.spyOn(kernel, 'tessellateBatch' as never);
    const singleSpy = vi.spyOn(kernel, 'tessellate');
    store.dispatch(
      addFeatureCommand(componentId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );
    const ctrl = createRebuildController(store, kernel);
    const r1 = await ctrl.rebuild();
    expect(r1.status).toBe('ok');
    expect(batchSpy).toHaveBeenCalledTimes(1);
    expect(singleSpy).not.toHaveBeenCalled();
    expect(ctrl.getMeshes()[0]?.mesh.meshVersion).toMatch(/^fake-.*:standard$/);
    await ctrl.rebuild();
    expect(batchSpy).toHaveBeenCalledTimes(1);
    ctrl.dispose();
  });

  it('replayAfterRestart clears cached meshes and replays document with skipHeapRecycle', async () => {
    const { store, sketchId, componentId } = seedRectSketch();
    const kernel = createFakeKernel();
    const rebuildSpy = vi.spyOn(kernel, 'rebuild');
    const batchSpy = vi.spyOn(kernel, 'tessellateBatch' as never);
    store.dispatch(
      addFeatureCommand(componentId, {
        id: 'ex-1',
        name: 'Extrude 1',
        suppressed: false,
        kind: 'extrude',
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );
    const ctrl = createRebuildController(store, kernel);
    await ctrl.rebuild();
    expect(batchSpy).toHaveBeenCalledTimes(1);

    const replayed = await ctrl.replayAfterRestart();
    expect(replayed?.status).toBe('ok');
    expect(rebuildSpy).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({ lane: 'commit', skipHeapRecycle: true }),
    );
    expect(batchSpy).toHaveBeenCalledTimes(2);
    expect(ctrl.getMeshes()).toHaveLength(1);
    ctrl.dispose();
  });
});
