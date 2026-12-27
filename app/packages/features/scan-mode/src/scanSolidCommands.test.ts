import { describe, expect, it } from 'vitest';
import {
  addAxisCommand,
  addPlaneCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  type DocumentStore,
  type NodeId,
} from '@3da/core';
import {
  buildMountingBossCommands,
  buildMountingHoleCommands,
  buildMountingSlotCommands,
  buildScanBridgeCommands,
  buildScanExtrudeCommands,
  buildScanFilletCommands,
  buildScanLoftCommands,
  buildScanRevolveCommands,
  collectClosedProjectSketches,
  collectExactScanBridgePoints,
  collectFittedMountReferences,
  validateSafeFilletResult,
} from './scanSolidCommands';

function makeStore() {
  let seq = 1;
  const nextId = (): NodeId => `n-${String(seq++)}`;
  const store = createDocumentStore(createDocument({ name: 'Scan Solids Test' }));
  return { store, nextId };
}

function getXyPlaneId(store: DocumentStore): NodeId {
  const doc = store.getDocument();
  const plane =
    Object.values(doc.nodes).find(
      (n) => n.kind === 'plane' && n.source.kind === 'base' && n.source.plane === 'XY',
    ) ?? Object.values(doc.nodes).find((n) => n.kind === 'plane');
  if (!plane) throw new Error('Expected XY plane node');
  return plane.id;
}

function addClosedCircleSketch(
  store: DocumentStore,
  nextId: () => NodeId,
  name: string,
  planeId: NodeId | undefined,
  cx = 0,
  cy = 0,
  dia = 12,
): { sketchId: NodeId; centerId: NodeId } {
  const sketchId = nextId();
  const centerId = nextId();
  store.dispatchBatch(`Add ${name}`, [
    createSketchCommand({
      id: sketchId,
      name,
      parentId: store.getDocument().activeComponentId,
      planeId,
      activate: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: centerId,
      kind: 'point',
      xMm: cx,
      yMm: cy,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: nextId(),
      kind: 'circle',
      centerPointId: centerId,
      diameterMm: dia,
      construction: false,
    }),
  ]);
  return { sketchId, centerId };
}

describe('scanSolidCommands (F5.1, F5.4, F5.6)', () => {
  it('emits native Extrude, Revolve, Hole, Slot, and Boss features with Undo/Redo', () => {
    const { store, nextId } = makeStore();
    const axisId = nextId();
    store.dispatch(
      addAxisCommand({
        id: axisId,
        kind: 'axis',
        name: 'Fitted Cyl Axis 1',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 10, y: 20, z: 5 },
        direction: { x: 0, y: 0, z: 1 },
        source: {
          kind: 'two-points',
          pointA: { x: 10, y: 20, z: 0 },
          pointB: { x: 10, y: 20, z: 10 },
        },
      }),
    );
    const { sketchId } = addClosedCircleSketch(
      store,
      nextId,
      'Scan Slice Sketch',
      getXyPlaneId(store),
    );
    const sketches = collectClosedProjectSketches(store.getDocument());
    expect(sketches.some((s) => s.id === sketchId && s.fromScan)).toBe(true);

    // Extrude
    const ext = buildScanExtrudeCommands(
      store.getDocument(),
      { sketchId, distanceMm: 14, direction: 'symmetric', operation: 'new-body' },
      nextId,
    );
    store.dispatchBatch(ext.name, ext.commands);
    const comp = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      comp?.kind === 'component' &&
        comp.features.some(
          (f: { id: NodeId; kind: string }) => f.id === ext.featureId && f.kind === 'extrude',
        ),
    ).toBe(true);

    // Revolve around fitted axis
    const rev = buildScanRevolveCommands(
      store.getDocument(),
      {
        sketchId,
        angleDeg: 180,
        axisKind: 'fitted-axis',
        fittedAxisId: axisId,
        operation: 'new-body',
      },
      nextId,
    );
    store.dispatchBatch(rev.name, rev.commands);
    const afterRev = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      afterRev?.kind === 'component' &&
        afterRev.features.some(
          (f: { id: NodeId; kind: string }) => f.id === rev.featureId && f.kind === 'revolve',
        ),
    ).toBe(true);

    // Mounting Hole on target solid
    const refs = collectFittedMountReferences(store.getDocument());
    const axisRef = refs.find((r) => r.id === axisId);
    if (!axisRef) throw new Error('Expected fitted axis reference');
    expect(axisRef).toBeDefined();
    const hole = buildMountingHoleCommands(
      store.getDocument(),
      {
        mountRef: axisRef,
        diameterMm: 4.3,
        depthMm: 12,
        throughAll: true,
        holeType: 'counterbore',
        targetSolidId: ext.featureId,
      },
      nextId,
    );
    store.dispatchBatch(hole.name, hole.commands);
    const afterHole = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      afterHole?.kind === 'component' &&
        afterHole.features.some(
          (f: { id: NodeId; kind: string; holeType?: string }) =>
            f.id === hole.featureId && f.kind === 'hole' && f.holeType === 'counterbore',
        ),
    ).toBe(true);

    // Mounting Slot
    const slot = buildMountingSlotCommands(
      store.getDocument(),
      {
        mountRef: axisRef,
        slotLengthMm: 10,
        widthMm: 4.3,
        depthMm: 6,
        angleDeg: 30,
        targetSolidId: ext.featureId,
      },
      nextId,
    );
    store.dispatchBatch(slot.name, slot.commands);
    const afterSlot = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      afterSlot?.kind === 'component' &&
        afterSlot.features.some(
          (f: { id: NodeId; kind: string }) => f.id === slot.featureId && f.kind === 'cut',
        ),
    ).toBe(true);

    // Mounting Boss (hollow collared)
    const boss = buildMountingBossCommands(
      store.getDocument(),
      {
        mountRef: axisRef,
        outerDiaMm: 12,
        pilotHoleDiaMm: 3.2,
        heightMm: 8,
        operation: 'join',
        targetSolidId: ext.featureId,
      },
      nextId,
    );
    store.dispatchBatch(boss.name, boss.commands);
    const afterBoss = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      afterBoss?.kind === 'component' &&
        afterBoss.features.some(
          (f: { id: NodeId; kind: string }) => f.id === boss.featureId && f.kind === 'extrude',
        ),
    ).toBe(true);
    expect(store.getDocument().scanRe?.features?.length).toBe(5);

    // Undo / Redo boss
    store.undo();
    const afterUndo = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      afterUndo?.kind === 'component' &&
        afterUndo.features.some((f: { id: NodeId }) => f.id === boss.featureId),
    ).toBe(false);
    store.redo();
    const afterRedo = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(
      afterRedo?.kind === 'component' &&
        afterRedo.features.some((f: { id: NodeId }) => f.id === boss.featureId),
    ).toBe(true);
  });

  it('collects exact bridge points on offset planes & 3D sketches with zero proximity auto-pick (F5.4)', () => {
    const { store, nextId } = makeStore();
    const xyId = getXyPlaneId(store);
    const offsetPlaneId = nextId();
    store.dispatch(
      addPlaneCommand({
        id: offsetPlaneId,
        kind: 'plane',
        name: 'Offset Plane 1',
        parentId: store.getDocument().activeComponentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 18 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 18 },
        fixedPlacement: true,
      }),
    );
    const skA = addClosedCircleSketch(store, nextId, 'Offset Sketch', offsetPlaneId, 4, 6, 8);
    const sk3dId = nextId();
    const pt3dId = nextId();
    store.dispatchBatch('Add 3D sketch', [
      createSketchCommand({
        id: sk3dId,
        name: 'Scan 3D Sketch',
        parentId: store.getDocument().activeComponentId,
        planeId: xyId,
        space: '3d',
        activate: false,
      }),
      addSketchEntityCommand(sk3dId, {
        id: pt3dId,
        kind: 'point',
        xMm: 22,
        yMm: 11,
        zMm: 31,
        construction: false,
      }),
    ]);

    const pts = collectExactScanBridgePoints(store.getDocument(), (pid) => {
      if (pid === offsetPlaneId) {
        return {
          origin: { x: 0, y: 0, z: 18 },
          xAxis: { x: 1, y: 0, z: 0 },
          yAxis: { x: 0, y: 1, z: 0 },
          normal: { x: 0, y: 0, z: 1 },
        };
      }
      return {
        origin: { x: 0, y: 0, z: 0 },
        xAxis: { x: 1, y: 0, z: 0 },
        yAxis: { x: 0, y: 1, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
      };
    });
    const pOffset = pts.find((p) => p.sketchId === skA.sketchId && p.pointId === skA.centerId);
    const p3d = pts.find((p) => p.sketchId === sk3dId && p.pointId === pt3dId);
    if (!pOffset || !p3d) throw new Error('Expected offset and 3D bridge points');
    expect(pOffset.isOffsetPlane).toBe(true);
    expect(pOffset.worldMm).toEqual({ x: 4, y: 6, z: 18 });
    expect(p3d.is3D).toBe(true);
    expect(p3d.worldMm).toEqual({ x: 22, y: 11, z: 31 });

    const bridge = buildScanBridgeCommands(
      store.getDocument(),
      {
        start: { sketchId: pOffset.sketchId, pointId: pOffset.pointId },
        end: { sketchId: p3d.sketchId, pointId: p3d.pointId },
        profile: { kind: 'rect', widthMm: 10, thicknessMm: 6 },
        operation: 'join',
      },
      nextId,
    );
    store.dispatchBatch(bridge.name, bridge.commands);
    const comp = store.getDocument().nodes[store.getDocument().activeComponentId];
    const brFeat =
      comp?.kind === 'component'
        ? comp.features.find((f: { id: NodeId }) => f.id === bridge.featureId)
        : undefined;
    expect(brFeat?.kind).toBe('bridge');
    if (brFeat?.kind === 'bridge') {
      expect(brFeat.nodeA).toEqual({ sketchId: skA.sketchId, pointId: skA.centerId });
      expect(brFeat.nodeB).toEqual({ sketchId: sk3dId, pointId: pt3dId });
    }

    // Loft requires 2 distinct closed sketches
    const skB = addClosedCircleSketch(store, nextId, 'Upper Sketch', xyId, 0, 0, 6);
    expect(
      buildScanLoftCommands(
        store.getDocument(),
        { profileSketchIds: [skA.sketchId], ruled: false },
        nextId,
      ),
    ).toBeNull();
    const loft = buildScanLoftCommands(
      store.getDocument(),
      { profileSketchIds: [skA.sketchId, skB.sketchId], ruled: true },
      nextId,
    );
    expect(loft).not.toBeNull();
  });

  it('builds fillet/chamfer commands and retains valid solid message on failure (F5.6)', () => {
    const { store, nextId } = makeStore();
    const res = buildScanFilletCommands(
      store.getDocument(),
      {
        mode: 'chamfer',
        edges: [{ featureId: 'f-1', roleA: 'top', roleB: 'side:0' }],
        radiusMm: 1.5,
      },
      nextId,
    );
    if (!res) throw new Error('Expected fillet command result');
    const fail = validateSafeFilletResult(
      {
        status: 'rolled-back',
        featureReports: [
          { featureId: res.featureId, status: 'failed', message: 'Radius too large' },
        ],
      },
      res.featureId,
    );
    expect(fail.ok).toBe(false);
    if (!fail.ok) expect(fail.message).toMatch(/Previous valid solid retained/);
    expect(validateSafeFilletResult({ status: 'ok', featureReports: [] }, res.featureId).ok).toBe(
      true,
    );
  });
});
