import { describe, expect, it } from 'vitest';
import { EndType, FillRule, JoinType, areaD, inflatePathsD, unionD, type PathD } from 'clipper2-ts';
import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  addScanNodeCommand,
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createDocument,
  createDocumentStore,
  createSketchCommand,
  getScanNodes,
  updateScanNodeCommand,
  upsertScanReFeatureCommand,
  type AxisNode,
  type PlaneNode,
  type PointNode,
  type ScanNode,
  type ScanTransform,
  type SketchNode,
  type Vec3,
} from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from '@3da/io';
import { stripReferenceScansFromDocument } from '../../../app/src/files/stripReferenceScans';
import {
  composeScanTransformMatrix,
  decomposeRigidTransformMatrix,
  inverseTransformPointByScan,
  transformPointByScan,
} from './scanAlignmentMath';
import { buildPointCloudData } from './scanParsers';
import { computeSectionSlice } from './scanSlice';
import type { ScanMeshData } from './scanTypes';

const OUTER_R = 14;
const INNER_R = 8;
const HEIGHT = 20;
const SEGMENTS = 32;

function buildHollowCollarMesh(): ScanMeshData {
  const positions: number[] = [];
  const indices: number[] = [];
  const pushRing = (r: number, z: number): number => {
    const base = positions.length / 3;
    for (let i = 0; i < SEGMENTS; i += 1) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, z);
    }
    return base;
  };
  const outerBot = pushRing(OUTER_R, 0);
  const outerTop = pushRing(OUTER_R, HEIGHT);
  const innerBot = pushRing(INNER_R, 0);
  const innerTop = pushRing(INNER_R, HEIGHT);

  const pushQuad = (a: number, b: number, c: number, d: number) => {
    indices.push(a, b, c, a, c, d);
  };
  for (let i = 0; i < SEGMENTS; i += 1) {
    const next = (i + 1) % SEGMENTS;
    // Outer wall (+normal outward)
    pushQuad(outerBot + i, outerBot + next, outerTop + next, outerTop + i);
    // Inner bore wall (+normal inward toward axis)
    pushQuad(innerBot + next, innerBot + i, innerTop + i, innerTop + next);
    // Bottom annular face (open bore inside INNER_R)
    pushQuad(outerBot + next, outerBot + i, innerBot + i, innerBot + next);
    // Top annular face (open bore inside INNER_R)
    pushQuad(outerTop + i, outerTop + next, innerTop + next, innerTop + i);
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
  };
}

function rayHitsTriangle(
  orig: readonly [number, number, number],
  dir: readonly [number, number, number],
  v0: readonly [number, number, number],
  v1: readonly [number, number, number],
  v2: readonly [number, number, number],
): boolean {
  const e1x = v1[0] - v0[0];
  const e1y = v1[1] - v0[1];
  const e1z = v1[2] - v0[2];
  const e2x = v2[0] - v0[0];
  const e2y = v2[1] - v0[1];
  const e2z = v2[2] - v0[2];
  const hx = dir[1] * e2z - dir[2] * e2y;
  const hy = dir[2] * e2x - dir[0] * e2z;
  const hz = dir[0] * e2y - dir[1] * e2x;
  const a = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(a) < 1e-8) return false;
  const f = 1 / a;
  const sx = orig[0] - v0[0];
  const sy = orig[1] - v0[1];
  const sz = orig[2] - v0[2];
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y;
  const qy = sz * e1x - sx * e1z;
  const qz = sx * e1y - sy * e1x;
  const v = f * (dir[0] * qx + dir[1] * qy + dir[2] * qz);
  if (v < 0 || u + v > 1) return false;
  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  return t > 1e-6;
}

function countAxialBoreHits(
  mesh: ScanMeshData,
  origZ: number,
  dirZ: 1 | -1,
): number {
  const offsets: readonly (readonly [number, number])[] = [
    [0, 0],
    [3, 0],
    [-3, 0],
    [0, 3],
    [0, -3],
    [3, 3],
    [-3, 3],
    [3, -3],
    [-3, -3],
  ];
  let hits = 0;
  for (const [ox, oy] of offsets) {
    let hitAny = false;
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const i0 = (mesh.indices[t] ?? 0) * 3;
      const i1 = (mesh.indices[t + 1] ?? 0) * 3;
      const i2 = (mesh.indices[t + 2] ?? 0) * 3;
      const hit = rayHitsTriangle(
        [ox, oy, origZ],
        [0, 0, dirZ],
        [mesh.positions[i0] ?? 0, mesh.positions[i0 + 1] ?? 0, mesh.positions[i0 + 2] ?? 0],
        [mesh.positions[i1] ?? 0, mesh.positions[i1 + 1] ?? 0, mesh.positions[i1 + 2] ?? 0],
        [mesh.positions[i2] ?? 0, mesh.positions[i2 + 1] ?? 0, mesh.positions[i2 + 2] ?? 0],
      );
      if (hit) {
        hitAny = true;
        break;
      }
    }
    if (hitAny) hits += 1;
  }
  return hits;
}

function makeCircleLoop(radius: number, segs: number, ccw: boolean): PathD {
  const out: PathD = [];
  for (let i = 0; i < segs; i += 1) {
    const a = ((ccw ? i : segs - i) / segs) * Math.PI * 2;
    out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return out;
}

function loopMeanRadius(loop: readonly { readonly x: number; readonly y: number }[]): number {
  let sum = 0;
  for (const p of loop) sum += Math.hypot(p.x, p.y);
  return sum / Math.max(1, loop.length);
}

function makeScanNode(
  id: string,
  parentId: string,
  name: string,
  transform: ScanTransform,
): ScanNode {
  return {
    id,
    kind: 'scan',
    name,
    fileName: `${name}.stl`,
    parentId,
    visible: true,
    locked: false,
    format: 'stl',
    sourceUnits: 'mm',
    scaleFactor: transform.scale.x,
    pointCount: SEGMENTS * 4,
    displayedPointCount: SEGMENTS * 4,
    hasNormals: true,
    hasColors: false,
    triangleCount: SEGMENTS * 8,
    boundsMm: { minX: -OUTER_R, minY: -OUTER_R, minZ: 0, maxX: OUTER_R, maxY: OUTER_R, maxZ: HEIGHT },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: true,
    byteLength: 1024,
    colorHex: '#2ec4c6',
    opacity: 0.85,
    transform,
  };
}

describe('scan registration, clearance winding, and Parts carry-over invariants', () => {
  it('verifies hollow collar fixture has 0/9 axial hits from both ends (open bore)', () => {
    const mesh = buildHollowCollarMesh();
    expect(countAxialBoreHits(mesh, HEIGHT + 30, -1)).toBe(0);
    expect(countAxialBoreHits(mesh, -30, 1)).toBe(0);
  });

  it('round-trips rigid transforms across 3D rotations and preserves caliper scale', () => {
    const caliperScale = 1.03125;
    const cases: readonly ScanTransform[] = [
      {
        positionMm: { x: 15, y: -10, z: 8 },
        rotationDeg: { x: 12, y: -18, z: 25 },
        scale: { x: caliperScale, y: caliperScale, z: caliperScale },
      },
      {
        positionMm: { x: -4.5, y: 7.25, z: 50 },
        rotationDeg: { x: 0, y: 0, z: 180 },
        scale: { x: caliperScale, y: caliperScale, z: caliperScale },
      },
      {
        positionMm: { x: 0, y: 0, z: -12 },
        rotationDeg: { x: 90, y: 0, z: 0 },
        scale: { x: 1.05, y: 1.05, z: 1.05 },
      },
    ];
    const probe: Vec3 = { x: 14, y: -6, z: 17 };
    for (const t of cases) {
      const mat = composeScanTransformMatrix(t);
      const back = decomposeRigidTransformMatrix(mat, t.scale);
      expect(back.scale.x).toBeCloseTo(t.scale.x, 6);
      expect(back.scale.y).toBeCloseTo(t.scale.y, 6);
      expect(back.scale.z).toBeCloseTo(t.scale.z, 6);
      expect(back.positionMm.x).toBeCloseTo(t.positionMm.x, 4);
      expect(back.positionMm.y).toBeCloseTo(t.positionMm.y, 4);
      expect(back.positionMm.z).toBeCloseTo(t.positionMm.z, 4);

      const world = transformPointByScan(probe, t);
      const roundTripped = inverseTransformPointByScan(world, t);
      expect(roundTripped.x).toBeCloseTo(probe.x, 4);
      expect(roundTripped.y).toBeCloseTo(probe.y, 4);
      expect(roundTripped.z).toBeCloseTo(probe.z, 4);
    }
  });

  it('slices translated collar at world mid-Z (2 loops) while local mid-Z misses (0 loops)', () => {
    const mesh = buildHollowCollarMesh();
    const cloud = buildPointCloudData(mesh.positions, undefined, undefined, mesh);
    const transform: ScanTransform = {
      positionMm: { x: 10, y: -5, z: 50 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    };

    const worldSlice = computeSectionSlice(
      cloud,
      { plane: 'XY', offsetMm: 60, flip: false, simplifyTolMm: 0.02 },
      transform,
    );
    expect(worldSlice.loops2D).toHaveLength(2);
    const radii = worldSlice.loops2D
      .map((loop) =>
        loop.reduce((acc, p) => acc + Math.hypot(p.x - 10, p.y - -5), 0) / Math.max(1, loop.length),
      )
      .sort((a, b) => a - b);
    expect(radii[0]).toBeCloseTo(INNER_R, 1);
    expect(radii[1]).toBeCloseTo(OUTER_R, 1);

    const localSlice = computeSectionSlice(
      cloud,
      { plane: 'XY', offsetMm: 10, flip: false, simplifyTolMm: 0.02 },
      transform,
    );
    expect(localSlice.loops2D).toHaveLength(0);
  });

  it('demonstrates Clipper2 EvenOdd winding normalization prevents dropped inner holes on same-wound loops', () => {
    const ccwOuter = makeCircleLoop(OUTER_R, 48, true);
    const ccwInner = makeCircleLoop(INNER_R, 48, true);
    const cwOuter = makeCircleLoop(OUTER_R, 48, false);
    const cwInner = makeCircleLoop(INNER_R, 48, false);
    expect(areaD(ccwOuter)).toBeGreaterThan(0);
    expect(areaD(ccwInner)).toBeGreaterThan(0);
    expect(areaD(cwOuter)).toBeLessThan(0);
    expect(areaD(cwInner)).toBeLessThan(0);

    // Same-wound concentric loops passed directly to inflatePathsD silently DROP the inner hole.
    const rawCcw = inflatePathsD([ccwOuter, ccwInner], 0.2, JoinType.Round, EndType.Polygon, 2, 4, 0.02);
    expect(rawCcw).toHaveLength(1);
    expect(loopMeanRadius(rawCcw[0] ?? [])).toBeCloseTo(OUTER_R + 0.2, 1);

    const rawCw = inflatePathsD([cwOuter, cwInner], 0.2, JoinType.Round, EndType.Polygon, 2, 4, 0.02);
    expect(rawCw).toHaveLength(1);
    expect(loopMeanRadius(rawCw[0] ?? [])).toBeCloseTo(OUTER_R + 0.2, 1);

    // Normalizing with unionD(FillRule.EvenOdd) preserves both loops regardless of input winding.
    for (const pair of [
      [ccwOuter, ccwInner],
      [cwOuter, cwInner],
    ]) {
      const normalized = unionD(pair, FillRule.EvenOdd, 4);
      const normClearance = inflatePathsD(normalized, 0.2, JoinType.Round, EndType.Polygon, 2, 4, 0.02);
      expect(normClearance).toHaveLength(2);
      const clearRadii = normClearance.map(loopMeanRadius).sort((a, b) => a - b);
      expect(clearRadii[0]).toBeCloseTo(INNER_R - 0.2, 1);
      expect(clearRadii[1]).toBeCloseTo(OUTER_R + 0.2, 1);

      const normWall = inflatePathsD(normClearance, 1.4, JoinType.Round, EndType.Polygon, 2, 4, 0.02);
      expect(normWall).toHaveLength(2);
      const wallRadii = normWall.map(loopMeanRadius).sort((a, b) => a - b);
      expect(wallRadii[0]).toBeCloseTo(INNER_R - 1.6, 1);
      expect(wallRadii[1]).toBeCloseTo(OUTER_R + 1.6, 1);
    }
  });

  it('preserves Phase 3 registration, primitives, fitted sketches across Undo/Redo, archive, and privacy strip', () => {
    const store = createDocumentStore(createDocument({ name: 'RegFitCarryOver.3da' }));
    const compId = store.getDocument().activeComponentId;
    const initialMoveTransform: ScanTransform = {
      positionMm: { x: 15, y: -10, z: 8 },
      rotationDeg: { x: 12, y: -18, z: 25 },
      scale: { x: 1, y: 1, z: 1 },
    };
    const fixedScan = makeScanNode('scan-fixed', compId, 'CollarFixed', {
      positionMm: { x: 0, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    });
    const movingScan = makeScanNode('scan-moving', compId, 'CollarMoving', initialMoveTransform);

    store.dispatch(addScanNodeCommand(fixedScan));
    store.dispatch(addScanNodeCommand(movingScan));
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 're-3d-sketch',
        kind: 'scan-3d-sketch',
        name: '3D Stroke',
        scanId: 'scan-fixed',
        suppressed: false,
        params: { pointCount: 8 },
      }),
    );
    store.dispatch(
      upsertScanReFeatureCommand({
        id: 're-surface',
        kind: 'scan-surface-fit',
        name: 'Fitted Patch',
        scanId: 'scan-fixed',
        suppressed: false,
        params: { rmsErrorMm: 0.04 },
      }),
    );

    const registeredTransform: ScanTransform = {
      positionMm: { x: 0, y: 0, z: 0 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    };
    store.dispatchBatch('Register scan', [
      updateScanNodeCommand('scan-moving', { transform: registeredTransform }, 'Register scan'),
      upsertScanReFeatureCommand({
        id: 're-reg',
        kind: 'scan-registration',
        name: 'Scan Registration',
        scanId: 'scan-moving',
        suppressed: false,
        params: { fixedScanId: 'scan-fixed', rmsErrorMm: 0.015, maxErrorMm: 0.03, overlapPct: 98, inlierCount: 120 },
      }),
    ]);

    expect((store.getDocument().nodes['scan-moving'] as ScanNode).transform?.positionMm.x).toBe(0);
    expect(store.getDocument().scanRe?.features?.map((f) => f.id)).toContain('re-reg');

    store.undo();
    expect((store.getDocument().nodes['scan-moving'] as ScanNode).transform?.positionMm.x).toBe(15);
    expect(store.getDocument().scanRe?.features?.map((f) => f.id)).not.toContain('re-reg');
    expect(store.getDocument().scanRe?.features?.map((f) => f.id)).toContain('re-surface');

    store.redo();
    expect((store.getDocument().nodes['scan-moving'] as ScanNode).transform?.positionMm.x).toBe(0);
    expect(store.getDocument().scanRe?.features?.map((f) => f.id)).toContain('re-reg');

    const planeNode: PlaneNode = {
      id: 'plane-fit',
      kind: 'plane',
      name: 'Fitted Plane',
      parentId: compId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 10 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'free' },
      fixedPlacement: true,
    };
    const axisNode: AxisNode = {
      id: 'axis-fit',
      kind: 'axis',
      name: 'Fitted Cylinder Axis',
      parentId: compId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      direction: { x: 0, y: 0, z: 1 },
      source: { kind: 'two-points', pointA: { x: 0, y: 0, z: 0 }, pointB: { x: 0, y: 0, z: HEIGHT } },
    };
    const pointNode: PointNode = {
      id: 'pt-fit',
      kind: 'point',
      name: 'Fitted Cylinder Center',
      parentId: compId,
      visible: true,
      locked: false,
      positionMm: { x: 0, y: 0, z: 10 },
      source: { kind: 'coordinates', positionMm: { x: 0, y: 0, z: 10 } },
    };

    store.dispatchBatch('Create fitted primitives and sketch', [
      addPlaneCommand(planeNode),
      upsertScanReFeatureCommand({
        id: 're-prim-plane',
        kind: 'scan-primitive-plane',
        name: 'Fitted Plane',
        scanId: 'scan-fixed',
        suppressed: false,
        params: { planeId: 'plane-fit', rmsErrorMm: 0.01, inlierPct: 100 },
      }),
      addAxisCommand(axisNode),
      addPointCommand(pointNode),
      upsertScanReFeatureCommand({
        id: 're-prim-cyl',
        kind: 'scan-primitive-cylinder',
        name: 'Fitted Cylinder',
        scanId: 'scan-fixed',
        suppressed: false,
        params: { axisId: 'axis-fit', pointId: 'pt-fit', radiusMm: OUTER_R, diameterMm: OUTER_R * 2 },
      }),
      createSketchCommand({ id: 'sk-fit', name: 'Fitted Scan Sketch', parentId: compId, planeId: 'plane-fit', activate: false }),
      addSketchEntityCommand('sk-fit', { id: 'c0', kind: 'point', xMm: 0, yMm: 0, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'cir-outer', kind: 'circle', centerPointId: 'c0', diameterMm: OUTER_R * 2, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'cir-inner', kind: 'circle', centerPointId: 'c0', diameterMm: INNER_R * 2, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'p-a', kind: 'point', xMm: -10, yMm: -18, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'p-b', kind: 'point', xMm: 10, yMm: -18, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'p-c', kind: 'point', xMm: 10, yMm: -12, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'line-h', kind: 'line', startPointId: 'p-a', endPointId: 'p-b', construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'line-v', kind: 'line', startPointId: 'p-b', endPointId: 'p-c', construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'arc-m', kind: 'point', xMm: 0, yMm: -9, construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'arc-1', kind: 'arc', startPointId: 'p-a', midPointId: 'arc-m', endPointId: 'p-c', construction: false }),
      addSketchEntityCommand('sk-fit', { id: 'sp-1', kind: 'spline', controlPointIds: ['p-a', 'arc-m', 'p-c'], curveMode: 'through', construction: false }),
      addSketchConstraintCommand('sk-fit', { id: 'cst-h', kind: 'horizontal', entityIds: ['line-h'] }),
      addSketchConstraintCommand('sk-fit', { id: 'cst-v', kind: 'vertical', entityIds: ['line-v'] }),
      addSketchConstraintCommand('sk-fit', { id: 'cst-conc', kind: 'concentric', entityIds: ['cir-outer', 'cir-inner'] }),
      addSketchDimensionCommand('sk-fit', { id: 'dim-d', kind: 'diameter', entityIds: ['cir-outer'], value: OUTER_R * 2, locked: true, reference: false, labelOffsetMm: { x: 4, y: 4 } }),
      addSketchDimensionCommand('sk-fit', { id: 'dim-l', kind: 'length', entityIds: ['line-h'], value: 20, locked: false, reference: true, labelOffsetMm: { x: 0, y: -4 } }),
      addSketchDimensionCommand('sk-fit', { id: 'dim-r', kind: 'radius', entityIds: ['arc-1'], value: 12, locked: false, reference: true, labelOffsetMm: { x: 2, y: 2 } }),
      upsertScanReFeatureCommand({
        id: 're-fit',
        kind: 'scan-fitted-sketch',
        name: 'Fitted Scan Sketch',
        scanId: 'scan-fixed',
        suppressed: false,
        params: { planeId: 'plane-fit', sketchId: 'sk-fit', offsetMm: 0.2, wallMm: 1.4, rmsErrorMm: 0.02 },
      }),
      upsertScanReFeatureCommand({
        id: 're-off',
        kind: 'scan-clearance-offset',
        name: 'Clearance Offset',
        scanId: 'scan-fixed',
        suppressed: false,
        params: { sketchId: 'sk-fit', offsetMm: 0.2, wallThicknessMm: 1.4 },
      }),
    ]);

    const packed = packProjectArchive({ document: store.getDocument(), savedAt: 1, attachments: {} });
    const reopened = unpackProjectArchive(packed).document;
    expect(getScanNodes(reopened)).toHaveLength(2);
    expect(reopened.scanRe?.features?.map((f) => f.id)).toEqual(
      expect.arrayContaining(['re-3d-sketch', 're-surface', 're-reg', 're-prim-plane', 're-prim-cyl', 're-fit', 're-off']),
    );
    const reopenedSk = reopened.nodes['sk-fit'] as SketchNode;
    expect(Object.keys(reopenedSk.entities)).toHaveLength(11);
    expect(Object.keys(reopenedSk.constraints)).toHaveLength(3);
    expect(Object.keys(reopenedSk.dimensions)).toHaveLength(3);

    const stripped = stripReferenceScansFromDocument(reopened);
    expect(getScanNodes(stripped)).toHaveLength(0);
    expect(stripped.nodes['plane-fit']?.kind).toBe('plane');
    expect(stripped.nodes['axis-fit']?.kind).toBe('axis');
    expect(stripped.nodes['pt-fit']?.kind).toBe('point');
    expect(stripped.nodes['sk-fit']?.kind).toBe('sketch');
  });
});
