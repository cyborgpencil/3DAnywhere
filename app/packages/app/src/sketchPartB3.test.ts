import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import {
  addSketchEntitiesCommand,
  createDefaultCamera,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  findBasePlaneId,
  type ExtrudeFeature,
  type MoveFeature,
  type PlaneNode,
  type RevolveFeature,
} from '@3da/core';
import { createFakeKernel, type KernelProfile2D } from '@3da/kernel';
import { computeGizmoScreenLayout, pickGizmoHandle, screenRayAt } from '@3da/render';
import { initPlanegcsSolver, type PlanegcsSketchSolver } from '@3da/sketch';
import { runRebuild } from '../../kernel/src/occt-worker/solidRebuild';
import { createSolidSession, disposeSolidSession } from '../../kernel/src/occt-worker/solidSession';
import { applyMoveDelta } from '../../features/move/src/applyMoveDelta';
import {
  buildCameraViewPlaneFrame,
  pickPlanePreviewQuad,
} from '../../features/sketch-on-face/src/planeMath';

let solver: PlanegcsSketchSolver;

beforeAll(async () => {
  solver = await initPlanegcsSolver({ useDefaultLocateFile: true });
});

afterAll(() => {
  solver.dispose();
});

function makeBoxProfile(
  id: string,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): KernelProfile2D {
  return {
    id,
    closed: true,
    boundsMm: { minX, minY, maxX, maxY },
    areaMm2: (maxX - minX) * (maxY - minY),
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ],
      },
    ],
  };
}

function makeXzProfile(id: string, minX: number, maxX: number, maxY: number): KernelProfile2D {
  return {
    id,
    closed: true,
    boundsMm: { minX, minY: 0, maxX, maxY },
    areaMm2: (maxX - minX) * maxY,
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeNormal: { x: 0, y: -1, z: 0 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: minX, y: 0 },
          { x: maxX, y: 0 },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ],
      },
    ],
  };
}

describe('Sketch & Part batch B3', () => {
  it('buildCameraViewPlaneFrame aligns to camera at origin and pickPlanePreviewQuad picks hit', () => {
    const camera = createDefaultCamera();
    const frame = buildCameraViewPlaneFrame(camera);
    expect(frame.origin).toEqual({ x: 0, y: 0, z: 0 });
    const dot =
      frame.normal.x * frame.xAxis.x +
      frame.normal.y * frame.xAxis.y +
      frame.normal.z * frame.xAxis.z;
    expect(Math.abs(dot)).toBeLessThan(1e-6);

    const frontCam = {
      ...camera,
      position: { x: 0, y: -200, z: 0 },
      target: { x: 0, y: 0, z: 0 },
      up: { x: 0, y: 0, z: 1 },
    };
    const frontFrame = buildCameraViewPlaneFrame(frontCam);
    const ray = screenRayAt({ x: 640, y: 360 }, frontCam, { width: 1280, height: 720 });
    const pick = pickPlanePreviewQuad(ray, [
      {
        id: 'xy',
        sizeMm: 80,
        frame: {
          origin: { x: 0, y: 0, z: 0 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
          yAxis: { x: 0, y: 1, z: 0 },
        },
      },
      { id: 'view', sizeMm: 88, frame: frontFrame },
    ]);
    expect(pick).toBe('view');
  });

  it('FakeKernel handles Extrude intersect, disjoint error, and Move rotation', async () => {
    const pA = makeBoxProfile('sk-a', 0, 0, 40, 20);
    const pB = makeBoxProfile('sk-b', 20, 0, 60, 20);
    const pDisjoint = makeBoxProfile('sk-far', 100, 100, 120, 120);
    const exA: ExtrudeFeature = {
      id: 'ex-a',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-a',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const exInt: ExtrudeFeature = {
      ...exA,
      id: 'ex-b',
      name: 'Extrude 2',
      sketchId: 'sk-b',
      operation: 'intersect',
      targetBodyIds: ['ex-a'],
    };
    const exRot: MoveFeature = {
      id: 'mv-1',
      name: 'Move 1',
      suppressed: false,
      kind: 'move',
      targetKind: 'solid',
      targetIds: ['ex-a'],
      deltaMm: { x: 0, y: 0, z: 5 },
      rotationDeg: { x: 0, y: 0, z: 90 },
    };

    const fake = createFakeKernel();
    const fakeRes = await fake.rebuild({
      profiles: { 'sk-a': pA, 'sk-b': pB },
      features: [exA, exInt, exRot],
    });
    expect(fakeRes.shapes[0]?.boundingBoxMm.min.z).toBeCloseTo(5, 3);
    expect(fakeRes.shapes[0]?.volumeMm3).toBeGreaterThan(0);

    const disjointFake = await fake.rebuild({
      profiles: { 'sk-a': pA, 'sk-far': pDisjoint },
      features: [exA, { ...exInt, sketchId: 'sk-far' }],
    });
    expect(disjointFake.status).toBe('rolled-back');
    expect(disjointFake.error?.code).toBe('volume-check-failed');
  });

  it('real OCCT handles Extrude/Revolve intersect, disjoint errors, and solid rotation', async () => {
    const pA = makeBoxProfile('sk-a', 0, 0, 40, 20);
    const pB = makeBoxProfile('sk-b', 20, 0, 60, 20);
    const pDisjoint = makeBoxProfile('sk-far', 100, 100, 120, 120);
    const exA: ExtrudeFeature = {
      id: 'ex-a',
      name: 'Extrude 1',
      suppressed: false,
      kind: 'extrude',
      sketchId: 'sk-a',
      profileId: null,
      distanceMm: 10,
      direction: 'positive',
    };
    const exInt: ExtrudeFeature = {
      ...exA,
      id: 'ex-b',
      name: 'Extrude 2',
      sketchId: 'sk-b',
      operation: 'intersect',
      targetBodyIds: ['ex-a'],
    };
    const exRot: MoveFeature = {
      id: 'mv-1',
      name: 'Move 1',
      suppressed: false,
      kind: 'move',
      targetKind: 'solid',
      targetIds: ['ex-a'],
      deltaMm: { x: 0, y: 0, z: 5 },
      rotationDeg: { x: 0, y: 0, z: 90 },
    };

    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const occtRes = runRebuild(session, {
        profiles: { 'sk-a': pA, 'sk-b': pB },
        features: [exA, exInt, exRot],
      });
      expect(occtRes.shapes[0]?.volumeMm3).toBeCloseTo(20 * 20 * 10, 0);
      expect(occtRes.shapes[0]?.boundingBoxMm.min.z).toBeCloseTo(5, 2);

      const revProfile = makeXzProfile('sk-rev', 15, 25, 10);
      const revInt: RevolveFeature = {
        id: 'rev-1',
        name: 'Revolve 1',
        suppressed: false,
        kind: 'revolve',
        sketchId: 'sk-rev',
        profileId: null,
        axis: { kind: 'base', axis: 'z' },
        angleMode: 'full',
        angleDeg: 360,
        angle2Deg: 0,
        flip: false,
        operation: 'intersect',
        targetBodyIds: ['ex-a'],
      };
      const revRes = runRebuild(session, {
        profiles: { 'sk-a': pA, 'sk-rev': revProfile },
        features: [exA, revInt],
      });
      expect(revRes.shapes[0]?.volumeMm3).toBeGreaterThan(0);

      const disjointOcct = runRebuild(session, {
        profiles: { 'sk-a': pA, 'sk-far': pDisjoint },
        features: [exA, { ...exInt, sketchId: 'sk-far' }],
      });
      expect(disjointOcct.status).toBe('rolled-back');
      expect(disjointOcct.error?.code).toBe('volume-check-failed');
    } finally {
      disposeSolidSession(session);
    }
  });

  it('planSketchMove unlocks to free plane with rotation and detaches face links; entities stay 2D', () => {
    const doc0 = createDocument();
    let seq = 0;
    const nextId = () => `id-${String(++seq)}`;
    const xyId = findBasePlaneId(doc0, 'XY');
    if (!xyId) throw new Error('expected XY plane');
    const facePlane: PlaneNode = {
      id: 'pl-face',
      kind: 'plane',
      name: 'Face plane',
      parentId: doc0.activeComponentId,
      visible: false,
      locked: false,
      source: { kind: 'face', featureId: 'ex-1', role: 'top' },
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
    };
    const seededStore = createDocumentStore({
      ...doc0,
      nodes: { ...doc0.nodes, 'pl-face': facePlane },
    });
    seededStore.dispatch(createSketchCommand({ id: 'sk-1', planeId: 'pl-face' }));
    seededStore.dispatch(
      addSketchEntitiesCommand('sk-1', [
        { id: 'p1', kind: 'point', xMm: 0, yMm: 0, construction: false, reference: true },
        { id: 'p2', kind: 'point', xMm: 10, yMm: 0, construction: false },
      ]),
    );

    const res = applyMoveDelta(
      { solids: [], sketches: ['sk-1'], planes: [], entities: null },
      { x: 0, y: 0, z: 15 },
      { store: seededStore, solver, nextId },
      { unlockPlane: true, rotationDeg: { x: 90, y: 0, z: 0 } },
    );
    expect(res.ok).toBe(true);
    const nextPlane = seededStore.getDocument().nodes['pl-face'];
    expect(nextPlane?.kind).toBe('plane');
    if (nextPlane?.kind === 'plane') {
      expect(nextPlane.source).toEqual({ kind: 'free' });
      expect(nextPlane.originMm.z).toBeCloseTo(25, 5);
      expect(nextPlane.normal.y).toBeCloseTo(-1, 5);
    }

    const entRes = applyMoveDelta(
      { solids: [], sketches: [], planes: [], entities: { sketchId: 'sk-1', entityIds: ['p2'] } },
      { x: 5, y: 0, z: 99 },
      { store: seededStore, solver, nextId },
      { unlockPlane: true, rotationDeg: { x: 45, y: 0, z: 0 } },
    );
    expect(entRes.ok).toBe(true);
    const comp = seededStore.getDocument().nodes[seededStore.getDocument().activeComponentId];
    if (comp?.kind === 'component') {
      const lastFeature = comp.features[comp.features.length - 1];
      expect(lastFeature?.kind === 'move' ? lastFeature.deltaMm.z : null).toBe(0);
    }
  });

  it('pickGizmoHandle hits rotation rings and gates Z/XY-tilt handles when zLocked is true', () => {
    const camera = createDefaultCamera();
    const viewport = { width: 1280, height: 720 };
    const pivot = { x: 0, y: 0, z: 0 };
    const layout = computeGizmoScreenLayout(pivot, camera, viewport);

    expect(
      pickGizmoHandle({
        pointerPx: { x: layout.rotZ.x, y: layout.rotZ.y },
        pivotMm: pivot,
        camera,
        viewport,
        mode: 'rotate',
      }),
    ).toBe('rot-z');

    expect(
      pickGizmoHandle({
        pointerPx: { x: layout.zTip.x, y: layout.zTip.y },
        pivotMm: pivot,
        camera,
        viewport,
        zLocked: true,
      }),
    ).not.toBe('axis-z');
  });
});
