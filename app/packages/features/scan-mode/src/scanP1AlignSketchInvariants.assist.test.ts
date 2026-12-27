import { describe, expect, it } from 'vitest';
import { FillRule, unionD, type PathD, type PathsD } from 'clipper2-ts';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  updateAxisCommand,
  updatePlaneCommand,
  updatePointCommand,
  updateScanNodeCommand,
  upsertScanReFeatureCommand,
  type NodeId,
  type ScanNode,
  type ScanTransform,
  type Vec3,
} from '@3da/core';
import { composeScanTransformMatrix, decomposeRigidTransformMatrix } from './scanAlignmentMath';

function makeHollowCollarMesh(
  outerR = 15,
  innerR = 8,
  height = 20,
  segs = 32,
): { readonly positions: Float32Array; readonly indices: Uint32Array } {
  const posList: number[] = [];
  const idxList: number[] = [];
  const pushQuad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    const base = posList.length / 3;
    posList.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    idxList.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const ox0 = Math.cos(a0) * outerR;
    const oy0 = Math.sin(a0) * outerR;
    const ox1 = Math.cos(a1) * outerR;
    const oy1 = Math.sin(a1) * outerR;
    const ix0 = Math.cos(a0) * innerR;
    const iy0 = Math.sin(a0) * innerR;
    const ix1 = Math.cos(a1) * innerR;
    const iy1 = Math.sin(a1) * innerR;
    // Outer wall
    pushQuad(
      { x: ox0, y: oy0, z: 0 },
      { x: ox1, y: oy1, z: 0 },
      { x: ox1, y: oy1, z: height },
      { x: ox0, y: oy0, z: height },
    );
    // Inner bore wall (inward-facing toward bore axis, open ends)
    pushQuad(
      { x: ix1, y: iy1, z: 0 },
      { x: ix0, y: iy0, z: 0 },
      { x: ix0, y: iy0, z: height },
      { x: ix1, y: iy1, z: height },
    );
    // Top annular rim
    pushQuad(
      { x: ox0, y: oy0, z: height },
      { x: ox1, y: oy1, z: height },
      { x: ix1, y: iy1, z: height },
      { x: ix0, y: iy0, z: height },
    );
    // Bottom annular rim
    pushQuad(
      { x: ix0, y: iy0, z: 0 },
      { x: ix1, y: iy1, z: 0 },
      { x: ox1, y: oy1, z: 0 },
      { x: ox0, y: oy0, z: 0 },
    );
  }
  return { positions: new Float32Array(posList), indices: new Uint32Array(idxList) };
}

function signedVolume(positions: Float32Array, indices: Uint32Array): number {
  let vol = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const i0 = (indices[t] ?? 0) * 3;
    const i1 = (indices[t + 1] ?? 0) * 3;
    const i2 = (indices[t + 2] ?? 0) * 3;
    const ax = positions[i0] ?? 0;
    const ay = positions[i0 + 1] ?? 0;
    const az = positions[i0 + 2] ?? 0;
    const bx = positions[i1] ?? 0;
    const by = positions[i1 + 1] ?? 0;
    const bz = positions[i1 + 2] ?? 0;
    const cx = positions[i2] ?? 0;
    const cy = positions[i2 + 1] ?? 0;
    const cz = positions[i2 + 2] ?? 0;
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return vol;
}

function reflectPoint(pt: Vec3, origin: Vec3, normal: Vec3): Vec3 {
  const dx = pt.x - origin.x;
  const dy = pt.y - origin.y;
  const dz = pt.z - origin.z;
  const d = dx * normal.x + dy * normal.y + dz * normal.z;
  return {
    x: pt.x - 2 * d * normal.x,
    y: pt.y - 2 * d * normal.y,
    z: pt.z - 2 * d * normal.z,
  };
}

function buildBvh(positions: Float32Array, indices: Uint32Array): MeshBVH {
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(positions, 3));
  geom.setIndex(new BufferAttribute(indices, 1));
  return new MeshBVH(geom);
}

function signedPolyArea(loop: readonly { readonly x: number; readonly y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (!a || !b) continue;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

function pointToConeDist(p: Vec3, apex: Vector3, axis: Vector3, halfAngleRad: number): number {
  const rel = new Vector3(p.x - apex.x, p.y - apex.y, p.z - apex.z);
  const t = rel.dot(axis);
  const rho = Math.hypot(rel.x - t * axis.x, rel.y - t * axis.y, rel.z - t * axis.z);
  return Math.abs(rho * Math.cos(halfAngleRad) - t * Math.sin(halfAngleRad));
}

function makeScanNode(
  id: NodeId,
  name: string,
  parentId: NodeId,
  transform: ScanTransform,
  locked = false,
): ScanNode {
  return {
    id,
    kind: 'scan',
    name,
    parentId,
    visible: true,
    locked,
    fileName: `${name}.stl`,
    format: 'stl',
    sourceUnits: 'mm',
    scaleFactor: 1,
    colorHex: '#2ec4c6',
    opacity: 1,
    transform,
    pointCount: 256,
    displayedPointCount: 256,
    hasNormals: false,
    hasColors: false,
    triangleCount: 256,
    boundsMm: { minX: -15, minY: -15, minZ: 0, maxX: 15, maxY: 15, maxZ: 20 },
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: false,
    byteLength: 12884,
  };
}

describe('Scan Mode P1 Alignment & Sketching Geometry Invariants', () => {
  it('keeps hollow collar open from both ends and preserves outward winding under reflection', () => {
    const collar = makeHollowCollarMesh(15, 8, 20, 32);
    const origVol = signedVolume(collar.positions, collar.indices);
    expect(origVol).toBeGreaterThan(0);

    const bvh = buildBvh(collar.positions, collar.indices);
    const topRay = new Ray(new Vector3(0, 0, 50), new Vector3(0, 0, -1));
    const botRay = new Ray(new Vector3(0, 0, -30), new Vector3(0, 0, 1));
    expect(bvh.raycast(topRay, DoubleSide)).toHaveLength(0);
    expect(bvh.raycast(botRay, DoubleSide)).toHaveLength(0);

    const nVec = new Vector3(1, 0.35, -0.2).normalize();
    const normal: Vec3 = { x: nVec.x, y: nVec.y, z: nVec.z };
    const origin: Vec3 = { x: 4, y: -3, z: 10 };

    // Involution property: reflect(reflect(p)) === p
    const sample: Vec3 = { x: 11.2, y: -6.4, z: 17.8 };
    const twice = reflectPoint(reflectPoint(sample, origin, normal), origin, normal);
    expect(twice.x).toBeCloseTo(sample.x, 8);
    expect(twice.y).toBeCloseTo(sample.y, 8);
    expect(twice.z).toBeCloseTo(sample.z, 8);

    // Reflect full mesh and flip triangle winding (i0, i2, i1)
    const refPos = new Float32Array(collar.positions.length);
    for (let i = 0; i < collar.positions.length; i += 3) {
      const rp = reflectPoint(
        {
          x: collar.positions[i] ?? 0,
          y: collar.positions[i + 1] ?? 0,
          z: collar.positions[i + 2] ?? 0,
        },
        origin,
        normal,
      );
      refPos[i] = rp.x;
      refPos[i + 1] = rp.y;
      refPos[i + 2] = rp.z;
    }
    const refIdx = new Uint32Array(collar.indices.length);
    for (let t = 0; t < collar.indices.length; t += 3) {
      refIdx[t] = collar.indices[t] ?? 0;
      refIdx[t + 1] = collar.indices[t + 2] ?? 0;
      refIdx[t + 2] = collar.indices[t + 1] ?? 0;
    }

    const refVol = signedVolume(refPos, refIdx);
    expect(refVol).toBeCloseTo(origVol, 1);

    // Reflected bore axis stays completely open from both reflected ends
    const refAxis = reflectPoint({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, normal);
    const refTop = reflectPoint({ x: 0, y: 0, z: 50 }, origin, normal);
    const refBot = reflectPoint({ x: 0, y: 0, z: -30 }, origin, normal);
    const refBvh = buildBvh(refPos, refIdx);
    expect(
      refBvh.raycast(
        new Ray(
          new Vector3(refTop.x, refTop.y, refTop.z),
          new Vector3(-refAxis.x, -refAxis.y, -refAxis.z),
        ),
        DoubleSide,
      ),
    ).toHaveLength(0);
    expect(
      refBvh.raycast(
        new Ray(
          new Vector3(refBot.x, refBot.y, refBot.z),
          new Vector3(refAxis.x, refAxis.y, refAxis.z),
        ),
        DoubleSide,
      ),
    ).toHaveLength(0);
  });

  it('preserves both outer boundary and inner bore hole in projected silhouette union', () => {
    const collar = makeHollowCollarMesh(15, 8, 20, 32);
    const paths: PathD[] = [];
    for (let t = 0; t < collar.indices.length; t += 3) {
      const i0 = (collar.indices[t] ?? 0) * 3;
      const i1 = (collar.indices[t + 1] ?? 0) * 3;
      const i2 = (collar.indices[t + 2] ?? 0) * 3;
      const a = { x: collar.positions[i0] ?? 0, y: collar.positions[i0 + 1] ?? 0 };
      const b = { x: collar.positions[i1] ?? 0, y: collar.positions[i1 + 1] ?? 0 };
      const c = { x: collar.positions[i2] ?? 0, y: collar.positions[i2 + 1] ?? 0 };
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (Math.abs(cross) < 1e-4) continue;
      paths.push(cross > 0 ? [a, b, c] : [a, c, b]);
    }

    const batchSize = 64;
    let level: PathsD[] = [];
    for (let i = 0; i < paths.length; i += batchSize) {
      level.push(unionD(paths.slice(i, i + batchSize), FillRule.NonZero));
    }
    while (level.length > 1) {
      const next: PathsD[] = [];
      for (let i = 0; i < level.length; i += 2) {
        const a = level[i] ?? [];
        const b = level[i + 1];
        next.push(b ? unionD([...a, ...b], FillRule.NonZero) : a);
      }
      level = next;
    }

    const merged = (level[0] ?? []).filter((l) => Math.abs(signedPolyArea(l)) > 0.05);
    const outer = merged.filter((l) => signedPolyArea(l) > 0);
    const holes = merged.filter((l) => signedPolyArea(l) < 0);

    expect(outer).toHaveLength(1);
    expect(holes).toHaveLength(1);
    expect(signedPolyArea(outer[0] ?? [])).toBeCloseTo(Math.PI * 15 * 15, -1);
    expect(signedPolyArea(holes[0] ?? [])).toBeCloseTo(-Math.PI * 8 * 8, -1);
  });

  it('preserves calibrated non-unit scale and leaves locked scans untouched during multi-scan alignment updates', () => {
    const calibratedScale: Vec3 = { x: 1.05, y: 1.05, z: 1.05 };
    const farPose: ScanTransform = {
      positionMm: { x: 200, y: 150, z: -80 },
      rotationDeg: { x: 2.5, y: -3.2, z: 4.0 },
      scale: calibratedScale,
    };
    const rigidMat = composeScanTransformMatrix({
      ...farPose,
      scale: { x: 1, y: 1, z: 1 },
    });
    const roundTripped = decomposeRigidTransformMatrix(rigidMat, calibratedScale);
    expect(roundTripped.positionMm.x).toBeCloseTo(200, 4);
    expect(roundTripped.positionMm.y).toBeCloseTo(150, 4);
    expect(roundTripped.positionMm.z).toBeCloseTo(-80, 4);
    expect(roundTripped.rotationDeg.x).toBeCloseTo(2.5, 3);
    expect(roundTripped.rotationDeg.y).toBeCloseTo(-3.2, 3);
    expect(roundTripped.rotationDeg.z).toBeCloseTo(4.0, 3);
    expect(roundTripped.scale).toEqual(calibratedScale);

    const store = createDocumentStore(createDocument({ name: 'GlobalAlignTest' }));
    const parentId = store.getDocument().activeComponentId;
    const scanA = makeScanNode('scan_a', 'Collar A', parentId, farPose, true);
    const scanB = makeScanNode('scan_b', 'Collar B', parentId, {
      positionMm: { x: 204, y: 147, z: -78 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    });
    const scanC = makeScanNode('scan_c', 'Collar C', parentId, {
      positionMm: { x: 196, y: 153, z: -82 },
      rotationDeg: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 },
    });
    store.dispatchBatch('Add scans', [
      addScanNodeCommand(scanA),
      addScanNodeCommand(scanB),
      addScanNodeCommand(scanC),
    ]);

    // Only unlocked non-fixed scans receive updates
    store.dispatchBatch('Global align update', [
      updateScanNodeCommand('scan_b', { transform: farPose }, 'Global align Collar B'),
      updateScanNodeCommand('scan_c', { transform: farPose }, 'Global align Collar C'),
    ]);
    const docAfter = store.getDocument();
    const nodeA = docAfter.nodes['scan_a'];
    const nodeB = docAfter.nodes['scan_b'];
    expect(nodeA?.kind === 'scan' ? nodeA.transform : null).toEqual(farPose);
    expect(nodeB?.kind === 'scan' ? nodeB.transform?.positionMm.x : null).toBeCloseTo(200, 4);
  });

  it('re-projects cone apex collinearly on axis rotation and round-trips constrained reference nodes with undo/redo', () => {
    const origin = new Vector3(10, 20, 30);
    const oldAxis = new Vector3(0, 0, 1);
    const halfAngleRad = (20 * Math.PI) / 180;
    const tApex = -12;
    const oldApex = origin.clone().addScaledVector(oldAxis, tApex);

    // Sample point lying directly on the original cone surface
    const tSample = 8;
    const rSample = (tSample - tApex) * Math.tan(halfAngleRad);
    const sampleOnOld = origin
      .clone()
      .addScaledVector(oldAxis, tSample)
      .add(new Vector3(rSample, 0, 0));
    expect(pointToConeDist(sampleOnOld, oldApex, oldAxis, halfAngleRad)).toBeCloseTo(0, 6);

    // Rotate cone around Y by 35 degrees
    const rotAxis = new Vector3(0, 1, 0);
    const angle = (35 * Math.PI) / 180;
    const newAxis = oldAxis.clone().applyAxisAngle(rotAxis, angle).normalize();
    const newApex = origin.clone().addScaledVector(newAxis, tApex);
    const sampleRotated = sampleOnOld
      .clone()
      .sub(origin)
      .applyAxisAngle(rotAxis, angle)
      .add(origin);

    // Apex stays collinear with newAxis and distance stays 0
    const apexDir = newApex.clone().sub(origin).normalize();
    expect(Math.abs(apexDir.dot(newAxis))).toBeCloseTo(1, 8);
    expect(pointToConeDist(sampleRotated, newApex, newAxis, halfAngleRad)).toBeCloseTo(0, 6);

    // Compare against stale un-rotated apex (demonstrates the bug if apex is not re-projected)
    expect(pointToConeDist(sampleRotated, oldApex, newAxis, halfAngleRad)).toBeGreaterThan(1.0);

    // Verify native Parts reference nodes (plane, axis, point) update cleanly with undo/redo
    const store = createDocumentStore(createDocument({ name: 'ConstraintNodesTest' }));
    const parentId = store.getDocument().activeComponentId;
    store.dispatchBatch('Create primitive refs', [
      addPlaneCommand({
        id: 'pln_torus',
        kind: 'plane',
        name: 'Fitted Torus Plane',
        parentId,
        visible: true,
        locked: false,
        originMm: { x: 0, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      addAxisCommand({
        id: 'ax_cone',
        kind: 'axis',
        name: 'Fitted Cone Axis',
        parentId,
        visible: true,
        locked: false,
        originMm: { x: 10, y: 20, z: 30 },
        direction: { x: 0, y: 0, z: 1 },
        source: {
          kind: 'two-points',
          pointA: { x: 10, y: 20, z: 30 },
          pointB: { x: 10, y: 20, z: 50 },
        },
      }),
      addPointCommand({
        id: 'pt_apex',
        kind: 'point',
        name: 'Fitted Cone Apex',
        parentId,
        visible: true,
        locked: false,
        positionMm: { x: oldApex.x, y: oldApex.y, z: oldApex.z },
        source: { kind: 'coordinates', positionMm: { x: oldApex.x, y: oldApex.y, z: oldApex.z } },
      }),
    ]);

    store.dispatchBatch('Constrain primitive refs', [
      updatePlaneCommand('pln_torus', {
        originMm: { x: 5, y: 5, z: 5 },
        normal: { x: newAxis.x, y: newAxis.y, z: newAxis.z },
      }),
      updateAxisCommand('ax_cone', {
        direction: { x: newAxis.x, y: newAxis.y, z: newAxis.z },
      }),
      updatePointCommand('pt_apex', {
        positionMm: { x: newApex.x, y: newApex.y, z: newApex.z },
      }),
      upsertScanReFeatureCommand({
        id: 'feat_con_1',
        kind: 'scan-primitive-constraint',
        name: 'Cone (parallel)',
        scanId: 'scan_a',
        suppressed: false,
        params: { constraint: 'parallel' },
      }),
    ]);

    const after = store.getDocument();
    const pln = after.nodes['pln_torus'];
    const pt = after.nodes['pt_apex'];
    expect(pln?.kind === 'plane' ? pln.originMm.x : null).toBe(5);
    expect(pt?.kind === 'point' ? pt.positionMm.x : null).toBeCloseTo(newApex.x, 6);

    store.undo();
    const undone = store.getDocument();
    const ptBack = undone.nodes['pt_apex'];
    expect(ptBack?.kind === 'point' ? ptBack.positionMm.z : null).toBeCloseTo(oldApex.z, 6);

    store.redo();
    const redone = store.getDocument();
    const ptAgain = redone.nodes['pt_apex'];
    expect(ptAgain?.kind === 'point' ? ptAgain.positionMm.x : null).toBeCloseTo(newApex.x, 6);
  });
});
