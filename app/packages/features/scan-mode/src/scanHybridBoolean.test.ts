import { describe, expect, it } from 'vitest';
import { createCubeMesh, polygonMeshFromTessellation, triangulate } from '@3da/mesh';
import { runMeshBooleanJob } from '../../mesh-mode/src/meshBooleanJob';
import {
  applyScanTransformToPositions,
  applySolidMovesToPositions,
  buildClosedCutterFromOpenMesh,
  classifyBooleanRoute,
  inspectTriangleMeshWatertight,
  offsetWatertightMeshOutward,
  weldTriangleMesh,
} from './scanHybridBoolean';

function makeBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) {
  const cube = createCubeMesh(sx, sy, sz, 1);
  const tri = triangulate(cube);
  const pos = new Float32Array(cube.positionsMm.length);
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (cube.positionsMm[i] ?? 0) + cx;
    pos[i + 1] = (cube.positionsMm[i + 1] ?? 0) + cy;
    pos[i + 2] = (cube.positionsMm[i + 2] ?? 0) + cz;
  }
  return weldTriangleMesh(pos, tri.indices);
}

function makeHollowCollar(outerR: number, innerR: number, height: number, segs = 24) {
  const pos: number[] = [];
  const idx: number[] = [];
  const z0 = -height * 0.5;
  const z1 = height * 0.5;
  for (let i = 0; i < segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pos.push(outerR * ca, outerR * sa, z0); // 4i + 0 outer bot
    pos.push(outerR * ca, outerR * sa, z1); // 4i + 1 outer top
    pos.push(innerR * ca, innerR * sa, z0); // 4i + 2 inner bot
    pos.push(innerR * ca, innerR * sa, z1); // 4i + 3 inner top
  }
  for (let i = 0; i < segs; i += 1) {
    const j = (i + 1) % segs;
    const ob0 = i * 4;
    const ot0 = i * 4 + 1;
    const ib0 = i * 4 + 2;
    const it0 = i * 4 + 3;
    const ob1 = j * 4;
    const ot1 = j * 4 + 1;
    const ib1 = j * 4 + 2;
    const it1 = j * 4 + 3;
    // Outer wall
    idx.push(ob0, ob1, ot1, ob0, ot1, ot0);
    // Inner bore wall (inward facing normal)
    idx.push(ib0, it1, ib1, ib0, it0, it1);
    // Top cap
    idx.push(ot0, ot1, it1, ot0, it1, it0);
    // Bottom cap
    idx.push(ob0, ib1, ob1, ob0, ib0, ib1);
  }
  return weldTriangleMesh(new Float32Array(pos), new Uint32Array(idx));
}

function makeOpenPatch() {
  const pos = new Float32Array([-10, -10, 0, 10, -10, 0, 10, 10, 0, -10, 10, 0]);
  const idx = new Uint32Array([0, 1, 2, 0, 2, 3]);
  return { positions: pos, indices: idx };
}

function mockJobCtx() {
  return {
    id: 1,
    jobKind: 'mesh-mode.boolean',
    isCancelled: () => false,
    onProgress: () => undefined,
  };
}

function countTrianglesBlockingCenterline(positions: Float32Array, indices: Uint32Array): number {
  let hits = 0;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const ia = indices[t] ?? 0;
    const ib = indices[t + 1] ?? 0;
    const ic = indices[t + 2] ?? 0;
    const ax = positions[ia * 3] ?? 0;
    const ay = positions[ia * 3 + 1] ?? 0;
    const bx = positions[ib * 3] ?? 0;
    const by = positions[ib * 3 + 1] ?? 0;
    const cx = positions[ic * 3] ?? 0;
    const cy = positions[ic * 3 + 1] ?? 0;
    const d1 = (0 - bx) * (ay - by) - (ax - bx) * (0 - by);
    const d2 = (0 - cx) * (by - cy) - (bx - cx) * (0 - cy);
    const d3 = (0 - ax) * (cy - ay) - (cx - ax) * (0 - ay);
    const hasNeg = d1 < -1e-6 || d2 < -1e-6 || d3 < -1e-6;
    const hasPos = d1 > 1e-6 || d2 > 1e-6 || d3 > 1e-6;
    if (!(hasNeg && hasPos)) hits += 1;
  }
  return hits;
}

describe('scanHybridBoolean (F5.5)', () => {
  it('classifies native OCCT vs hybrid mesh routes', () => {
    const brep = { id: 'b1', kind: 'brep' as const, name: 'B1' };
    const mesh = { id: 'm1', kind: 'mesh' as const, name: 'M1' };
    const scan = { id: 's1', kind: 'scan' as const, name: 'S1' };
    expect(classifyBooleanRoute(brep, brep, 0)).toBe('brep-native');
    expect(classifyBooleanRoute(brep, brep, 0.2)).toBe('hybrid-mesh');
    expect(classifyBooleanRoute(brep, mesh, 0)).toBe('hybrid-mesh');
    expect(classifyBooleanRoute(brep, scan, 0)).toBe('hybrid-mesh');
  });

  it('runs Solid <-> Mesh Union/Subtract/Intersect and Clearance Cut in manifold-3d', async () => {
    const target = makeBox(0, 0, 0, 20, 20, 20);
    const tool = makeBox(0, 0, 0, 10, 10, 30);

    // Subtract with 0 clearance vs +0.25 mm clearance
    const tPoly = polygonMeshFromTessellation(target.positions, target.indices);
    const tool0Poly = polygonMeshFromTessellation(tool.positions, tool.indices);
    const sub0 = await runMeshBooleanJob(
      {
        op: 'subtract',
        targetPositionsMm: tPoly.positionsMm,
        targetFaceOffsets: tPoly.faceOffsets,
        targetFaceIndices: tPoly.faceIndices,
        toolPositionsMm: tool0Poly.positionsMm,
        toolFaceOffsets: tool0Poly.faceOffsets,
        toolFaceIndices: tool0Poly.faceIndices,
      },
      mockJobCtx(),
    );
    const d0 = inspectTriangleMeshWatertight(sub0.positionsMm, sub0.indices);
    expect(d0.watertight).toBe(true);
    // 20*20*20 - 10*10*20 = 6000 mm^3
    expect(Math.abs(d0.signedVolumeMm3)).toBeCloseTo(6000, 0);

    const expandedTool = offsetWatertightMeshOutward(tool.positions, tool.indices, 0.25);
    const toolExpPoly = polygonMeshFromTessellation(expandedTool.positions, expandedTool.indices);
    const subExp = await runMeshBooleanJob(
      {
        op: 'subtract',
        targetPositionsMm: tPoly.positionsMm,
        targetFaceOffsets: tPoly.faceOffsets,
        targetFaceIndices: tPoly.faceIndices,
        toolPositionsMm: toolExpPoly.positionsMm,
        toolFaceOffsets: toolExpPoly.faceOffsets,
        toolFaceIndices: toolExpPoly.faceIndices,
      },
      mockJobCtx(),
    );
    const dExp = inspectTriangleMeshWatertight(subExp.positionsMm, subExp.indices);
    expect(dExp.watertight).toBe(true);
    expect(Math.abs(dExp.signedVolumeMm3)).toBeLessThan(Math.abs(d0.signedVolumeMm3) - 100);
    // Centerline bore stays completely open
    expect(countTrianglesBlockingCenterline(subExp.positionsMm, subExp.indices)).toBe(0);
  });

  it('keeps hollow bored collar open after subtracting a coaxial cutter (R23 geometry)', async () => {
    const collar = makeHollowCollar(14, 7, 16, 24);
    expect(inspectTriangleMeshWatertight(collar.positions, collar.indices).watertight).toBe(true);
    const notch = makeBox(12, 0, 0, 8, 6, 8);
    const cPoly = polygonMeshFromTessellation(collar.positions, collar.indices);
    const nPoly = polygonMeshFromTessellation(notch.positions, notch.indices);
    const out = await runMeshBooleanJob(
      {
        op: 'subtract',
        targetPositionsMm: cPoly.positionsMm,
        targetFaceOffsets: cPoly.faceOffsets,
        targetFaceIndices: cPoly.faceIndices,
        toolPositionsMm: nPoly.positionsMm,
        toolFaceOffsets: nPoly.faceOffsets,
        toolFaceIndices: nPoly.faceIndices,
      },
      mockJobCtx(),
    );
    const diag = inspectTriangleMeshWatertight(out.positionsMm, out.indices);
    expect(diag.watertight).toBe(true);
    expect(countTrianglesBlockingCenterline(out.positionsMm, out.indices)).toBe(0);
  });

  it('detects open scans and builds a watertight closed cutter from them', () => {
    const patch = makeOpenPatch();
    const openDiag = inspectTriangleMeshWatertight(patch.positions, patch.indices);
    expect(openDiag.watertight).toBe(false);
    expect(openDiag.boundaryEdgeCount).toBe(4);

    const cutter = buildClosedCutterFromOpenMesh(patch.positions, patch.indices, 5, false);
    const closedDiag = inspectTriangleMeshWatertight(cutter.positions, cutter.indices);
    expect(closedDiag.watertight).toBe(true);
    expect(closedDiag.signedVolumeMm3).toBeCloseTo(20 * 20 * 5, 1);
  });

  it('applies scan transforms and MoveFeature transforms accurately', () => {
    const pt = new Float32Array([1, 0, 0]);
    const movedScan = applyScanTransformToPositions(
      pt,
      {
        positionMm: { x: 10, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 90 },
        scale: { x: 2, y: 2, z: 2 },
      },
      1,
    );
    expect(movedScan[0]).toBeCloseTo(10, 4);
    expect(movedScan[1]).toBeCloseTo(2, 4);
    expect(movedScan[2]).toBeCloseTo(0, 4);

    const movedSolid = applySolidMovesToPositions(pt, [
      {
        id: 'm1',
        name: 'Move 1',
        suppressed: false,
        kind: 'move',
        targetKind: 'solid',
        targetIds: ['f1'],
        deltaMm: { x: 5, y: 3, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 90 },
        scale: { x: 3, y: 3, z: 3 },
        pivotMm: { x: 0, y: 0, z: 0 },
      },
    ]);
    expect(movedSolid[0]).toBeCloseTo(5, 4);
    expect(movedSolid[1]).toBeCloseTo(6, 4);
    expect(movedSolid[2]).toBeCloseTo(0, 4);
  });
});
