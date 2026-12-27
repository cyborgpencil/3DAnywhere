import type { ScanTransform, Vec3, WorldScanMesh } from '@3da/core';
import { Vector3 } from 'three';
import { composeScanTransformMatrix, transformPositionsByScan } from './scanAlignmentMath';
import { buildScanMeshBvh } from './scanSketch3dSnap';
import type { ScanPointCloudData } from './scanTypes';

export type SymmetrySeedMode = 'X' | 'Y' | 'Z' | 'three-points' | 'line';

export type SymmetryPlaneSpec = {
  readonly originMm: Vec3;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
};

export type SymmetryEvalOptions = {
  readonly toleranceMm?: number | undefined;
  readonly maxSamples?: number | undefined;
  readonly triangleFilter?: ReadonlySet<number> | undefined;
  readonly includeMirroredMesh?: boolean | undefined;
};

export type SymmetryPlaneResult = {
  readonly plane: SymmetryPlaneSpec;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly withinTolerancePct: number;
  readonly toleranceMm: number;
  readonly sampleCount: number;
  readonly iterations: number;
  readonly selectionDriven: boolean;
  readonly mirroredMesh: WorldScanMesh | null;
};

export function makePlaneFrameFromNormal(originMm: Vec3, normalRaw: Vec3): SymmetryPlaneSpec {
  const n = new Vector3(normalRaw.x, normalRaw.y, normalRaw.z);
  if (n.lengthSq() < 1e-12) throw new Error('Symmetry plane normal cannot be zero.');
  n.normalize();
  const ref = Math.abs(n.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const x = ref.sub(n.clone().multiplyScalar(ref.dot(n))).normalize();
  const y = new Vector3().crossVectors(n, x).normalize();
  return {
    originMm: { x: originMm.x, y: originMm.y, z: originMm.z },
    normal: { x: n.x, y: n.y, z: n.z },
    xAxis: { x: x.x, y: x.y, z: x.z },
    yAxis: { x: y.x, y: y.y, z: y.z },
  };
}

/** Reflects a 3D point across an arbitrary symmetry plane. */
export function reflectPointAcrossPlane(pt: Vec3, plane: SymmetryPlaneSpec): Vec3 {
  const dx = pt.x - plane.originMm.x;
  const dy = pt.y - plane.originMm.y;
  const dz = pt.z - plane.originMm.z;
  const d = dx * plane.normal.x + dy * plane.normal.y + dz * plane.normal.z;
  return {
    x: pt.x - 2 * d * plane.normal.x,
    y: pt.y - 2 * d * plane.normal.y,
    z: pt.z - 2 * d * plane.normal.z,
  };
}

/** Rotates a plane normal around its orthogonal `xAxis`/`yAxis` and shifts along its normal. */
export function adjustSymmetryPlane(
  plane: SymmetryPlaneSpec,
  deltaOffsetMm: number,
  tiltXDeg: number,
  tiltYDeg: number,
): SymmetryPlaneSpec {
  const rx = (tiltXDeg * Math.PI) / 180;
  const ry = (tiltYDeg * Math.PI) / 180;
  const n = new Vector3(plane.normal.x, plane.normal.y, plane.normal.z);
  const x = new Vector3(plane.xAxis.x, plane.xAxis.y, plane.xAxis.z);
  const y = new Vector3(plane.yAxis.x, plane.yAxis.y, plane.yAxis.z);
  if (Math.abs(rx) > 1e-8) n.applyAxisAngle(x, rx);
  if (Math.abs(ry) > 1e-8) n.applyAxisAngle(y, ry);
  n.normalize();
  const origin: Vec3 = {
    x: plane.originMm.x + plane.normal.x * deltaOffsetMm,
    y: plane.originMm.y + plane.normal.y * deltaOffsetMm,
    z: plane.originMm.z + plane.normal.z * deltaOffsetMm,
  };
  return makePlaneFrameFromNormal(origin, { x: n.x, y: n.y, z: n.z });
}

export function sampleSymmetryPoints(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  triangleFilter: ReadonlySet<number> | undefined,
  maxSamples: number,
): readonly Vec3[] {
  const out: Vec3[] = [];
  if (cloud.mesh && cloud.mesh.indices.length >= 3 && triangleFilter && triangleFilter.size > 0) {
    const pos = transformPositionsByScan(cloud.mesh.positions, transform);
    const idx = cloud.mesh.indices;
    const tris = Array.from(triangleFilter);
    const step = Math.max(1, Math.floor(tris.length / maxSamples));
    for (let i = 0; i < tris.length; i += step) {
      const t = (tris[i] ?? 0) * 3;
      const ia = (idx[t] ?? 0) * 3;
      const ib = (idx[t + 1] ?? 0) * 3;
      const ic = (idx[t + 2] ?? 0) * 3;
      out.push({
        x: ((pos[ia] ?? 0) + (pos[ib] ?? 0) + (pos[ic] ?? 0)) / 3,
        y: ((pos[ia + 1] ?? 0) + (pos[ib + 1] ?? 0) + (pos[ic + 1] ?? 0)) / 3,
        z: ((pos[ia + 2] ?? 0) + (pos[ib + 2] ?? 0) + (pos[ic + 2] ?? 0)) / 3,
      });
    }
    return out;
  }
  const srcPos = cloud.mesh ? cloud.mesh.positions : cloud.positions;
  const worldPos = transformPositionsByScan(srcPos, transform);
  const count = Math.floor(worldPos.length / 3);
  const step = Math.max(1, Math.floor(count / maxSamples));
  for (let i = 0; i < count; i += step) {
    const o = i * 3;
    out.push({ x: worldPos[o] ?? 0, y: worldPos[o + 1] ?? 0, z: worldPos[o + 2] ?? 0 });
  }
  return out;
}

export function computeWorldCentroid(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  triangleFilter?: ReadonlySet<number>,
): Vec3 {
  const pts = sampleSymmetryPoints(cloud, transform, triangleFilter, 512);
  if (pts.length === 0) {
    const b = cloud.boundsMm;
    const c = new Vector3(
      (b.minX + b.maxX) * 0.5,
      (b.minY + b.maxY) * 0.5,
      (b.minZ + b.maxZ) * 0.5,
    ).applyMatrix4(composeScanTransformMatrix(transform));
    return { x: c.x, y: c.y, z: c.z };
  }
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const p of pts) {
    sx += p.x;
    sy += p.y;
    sz += p.z;
  }
  return { x: sx / pts.length, y: sy / pts.length, z: sz / pts.length };
}

function mapSymmetryErrorColor(errMm: number, tolMm: number): readonly [number, number, number] {
  const tol = Math.max(1e-3, tolMm);
  if (errMm <= tol) return [0x2e / 255, 0xc4 / 255, 0xc6 / 255]; // cyan
  if (errMm <= tol * 2) {
    const t = (errMm - tol) / tol;
    return [
      0x2e / 255 + ((0xf4 - 0x2e) / 255) * t,
      0xc4 / 255 + ((0xc4 - 0xc4) / 255) * t,
      0xc6 / 255 + ((0x30 - 0xc6) / 255) * t,
    ];
  }
  const t = Math.min(1, (errMm - tol * 2) / Math.max(tol, tol * 2));
  return [
    0xf4 / 255 + ((0xff - 0xf4) / 255) * t,
    0xc4 / 255 + ((0x70 - 0xc4) / 255) * t,
    0x30 / 255 + ((0x20 - 0x30) / 255) * t,
  ];
}

/**
 * Builds a non-destructive reflected `WorldScanMesh` colored by distance back to the scan BVH.
 * Flips triangle winding so outward normals remain consistent after reflection.
 */
export function buildMirroredOverlayMesh(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  plane: SymmetryPlaneSpec,
  toleranceMm: number,
): WorldScanMesh | null {
  const mesh = cloud.mesh;
  if (!mesh || mesh.indices.length < 3) return null;
  const worldPos = transformPositionsByScan(mesh.positions, transform);
  const vCount = Math.floor(worldPos.length / 3);
  const reflectedPos = new Float32Array(worldPos.length);
  const vertexColors = new Float32Array(worldPos.length);
  const bvhHandle = buildScanMeshBvh(mesh, transform);
  const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const query = new Vector3();
  for (let v = 0; v < vCount; v += 1) {
    const o = v * 3;
    const r = reflectPointAcrossPlane(
      { x: worldPos[o] ?? 0, y: worldPos[o + 1] ?? 0, z: worldPos[o + 2] ?? 0 },
      plane,
    );
    reflectedPos[o] = r.x;
    reflectedPos[o + 1] = r.y;
    reflectedPos[o + 2] = r.z;
    query.set(r.x, r.y, r.z);
    const hit = bvhHandle.bvh.closestPointToPoint(query, target);
    const dist = hit ? hit.distance : toleranceMm * 3;
    const [cr, cg, cb] = mapSymmetryErrorColor(dist, toleranceMm);
    vertexColors[o] = cr;
    vertexColors[o + 1] = cg;
    vertexColors[o + 2] = cb;
  }
  const flippedIndices = new Uint32Array(mesh.indices.length);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    flippedIndices[t] = mesh.indices[t] ?? 0;
    flippedIndices[t + 1] = mesh.indices[t + 2] ?? 0;
    flippedIndices[t + 2] = mesh.indices[t + 1] ?? 0;
  }
  return {
    positions: reflectedPos,
    indices: flippedIndices,
    vertexColors,
  };
}
