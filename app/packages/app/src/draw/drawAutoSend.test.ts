import { afterEach, describe, expect, it } from 'vitest';
import {
  addFeatureCommand,
  addSketchEntityCommand,
  createSketchCommand,
  find2DFolder,
  findBasePlaneId,
  isDrawNodeEffectivelyLocked,
  isNodeInside2DFolder,
  resetFeatureFlags,
  setFeatureFlagOverride,
  updateDrawLayerCommand,
} from '@3da/core';
import { getVisibleSketches } from '@3da/io';
import { createAppRuntime } from '../runtime';
import {
  autoSendFinishedSketchTo2D,
  createDrawLayerInStore,
  resetDrawLayersUi,
  setActiveDrawLayerId,
} from './drawLayersState';
import { collectComponentAnd2DSketchIds } from './drawSketchQuery';
import { listExtrudableSketchOptions } from '../model/extrudeSketchOptions';
import { finishActiveSketch } from '../sketchViewCubeHandlers';

afterEach(() => {
  resetFeatureFlags();
  resetDrawLayersUi();
});

function addRectangleEntities(
  rt: ReturnType<typeof createAppRuntime>,
  sketchId: string,
  sizeMm = 20,
): void {
  const p1 = rt.nextId();
  const p2 = rt.nextId();
  const p3 = rt.nextId();
  const p4 = rt.nextId();
  rt.store.dispatchBatch('Draw rectangle', [
    addSketchEntityCommand(sketchId, {
      id: p1,
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p2,
      kind: 'point',
      xMm: sizeMm,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p3,
      kind: 'point',
      xMm: sizeMm,
      yMm: sizeMm,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: p4,
      kind: 'point',
      xMm: 0,
      yMm: sizeMm,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: rt.nextId(),
      kind: 'line',
      startPointId: p1,
      endPointId: p2,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: rt.nextId(),
      kind: 'line',
      startPointId: p2,
      endPointId: p3,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: rt.nextId(),
      kind: 'line',
      startPointId: p3,
      endPointId: p4,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: rt.nextId(),
      kind: 'line',
      startPointId: p4,
      endPointId: p1,
      construction: false,
    }),
  ]);
}

describe('drawAutoSend & 2D layer sketch integration', () => {
  it('auto-sends planar sketches on finish in 1 undo step while preserving Part Extrude links', () => {
    setFeatureFlagOverride('drawMode', true);
    const rt = createAppRuntime();
    rt.resetForTest({ withActiveSketch: true, deterministicIds: true });
    const sketchId = rt.store.getDocument().activeSketchId;
    if (!sketchId) throw new Error('Expected active sketch');
    const compId = rt.store.getDocument().activeComponentId;
    addRectangleEntities(rt, sketchId, 24);

    // Extrude references sketchId; finishActiveSketch auto-sends sketchId into 2D folder
    rt.store.dispatch(
      addFeatureCommand(compId, {
        id: rt.nextId(),
        kind: 'extrude',
        name: 'Extrude 1',
        suppressed: false,
        sketchId,
        profileId: null,
        distanceMm: 10,
        direction: 'positive',
      }),
    );

    finishActiveSketch(rt);
    const afterFinish = rt.store.getDocument();
    expect(afterFinish.activeSketchId).toBeNull();
    expect(find2DFolder(afterFinish)).toBeDefined();
    expect(isNodeInside2DFolder(afterFinish, sketchId)).toBe(true);
    expect(collectComponentAnd2DSketchIds(afterFinish)).toContain(sketchId);
    expect(listExtrudableSketchOptions(afterFinish).some((o) => o.id === sketchId)).toBe(true);

    // Downstream ExtrudeFeature.sketchId stays intact
    const compAfter = afterFinish.nodes[compId];
    if (compAfter?.kind !== 'component') throw new Error('Component missing');
    expect(compAfter.features[0]?.kind === 'extrude' && compAfter.features[0].sketchId).toBe(
      sketchId,
    );

    // 1-step Undo puts the sketch back out of the 2D folder cleanly
    expect(rt.store.undo()).toBe('document');
    expect(isNodeInside2DFolder(rt.store.getDocument(), sketchId)).toBe(false);
  });

  it('auto-sends 3D sketches into the active unlocked layer and keeps locked sketches exportable', () => {
    setFeatureFlagOverride('drawMode', true);
    const rt = createAppRuntime();
    rt.resetForTest({ withActiveSketch: false, deterministicIds: true });
    const layerId = createDrawLayerInStore(rt, 'Paths');
    setActiveDrawLayerId(layerId);

    const s3dId = rt.nextId();
    rt.store.dispatch(createSketchCommand({ id: s3dId, space: '3d', activate: true }));
    const a = rt.nextId();
    const b = rt.nextId();
    rt.store.dispatchBatch('3D line', [
      addSketchEntityCommand(s3dId, {
        id: a,
        kind: 'point',
        xMm: 0,
        yMm: 0,
        zMm: 0,
        construction: false,
      }),
      addSketchEntityCommand(s3dId, {
        id: b,
        kind: 'point',
        xMm: 12,
        yMm: 0,
        zMm: 8,
        construction: false,
      }),
      addSketchEntityCommand(s3dId, {
        id: rt.nextId(),
        kind: 'line',
        startPointId: a,
        endPointId: b,
        construction: false,
      }),
    ]);

    expect(autoSendFinishedSketchTo2D(rt, s3dId)).toBe(true);
    expect(rt.store.getDocument().nodes[s3dId]?.parentId).toBe(layerId);

    // Lock the layer -> descendant sketch is effectively locked, yet remains visible for Export SVG
    rt.store.dispatch(updateDrawLayerCommand(layerId, { locked: true }));
    const docLocked = rt.store.getDocument();
    expect(isDrawNodeEffectivelyLocked(docLocked, s3dId)).toBe(true);
    const visibleForExport = getVisibleSketches(docLocked);
    expect(visibleForExport.some((s) => s.id === s3dId)).toBe(true);

    // Hidden layer cascades and excludes child from getVisibleSketches
    rt.store.dispatch(updateDrawLayerCommand(layerId, { visible: false }));
    expect(getVisibleSketches(rt.store.getDocument()).some((s) => s.id === s3dId)).toBe(false);
  });

  it('is a no-op when drawMode flag is OFF', () => {
    setFeatureFlagOverride('drawMode', false);
    const rt = createAppRuntime();
    rt.resetForTest({ withActiveSketch: false, deterministicIds: true });
    const xyId = findBasePlaneId(rt.store.getDocument(), 'XY');
    if (!xyId) throw new Error('XY plane missing');
    const skId = rt.nextId();
    rt.store.dispatch(createSketchCommand({ id: skId, planeId: xyId, activate: true }));
    addRectangleEntities(rt, skId, 10);
    expect(autoSendFinishedSketchTo2D(rt, skId)).toBe(false);
    expect(find2DFolder(rt.store.getDocument())).toBeUndefined();
  });
});
