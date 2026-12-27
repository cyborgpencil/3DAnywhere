import type { MoveFeature, ScanTransform, Vec3 } from '@3da/core';
import { transformPositionsByScan } from './scanAlignment';
import type { HybridBooleanBodyRef, HybridBooleanRoute } from './scanSolidTypes';

export type WeldedTriangleMesh = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
};

export type MeshWatertightReport = {
  readonly watertight: boolean;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly triangleCount: number;
  readonly signedVolumeMm3: number;
};

export type OffsetMeshResult = {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly invertedTriangleCount: number;
};

function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

function quantizeCoord(v: number, invTol: number): number {
  const q = Math.round(v * invTol);
  return Object.is(q, -0) ? 0 : q;
}

/** Spatially welds near-duplicate vertices and drops degenerate triangles for manifold Booleans. */
export function weldTriangleMesh(
  positions: Float32Array,
  indices: Uint32Array,
  tolMm = 1e-4,
): WeldedTriangleMesh {
  const invTol = 1 / Math.max(tolMm, 1e-7);
  const vertMap = new Map<string, number>();
  const vertCount = Math.floor(positions.length / 3);
  const remap = new Uint32Array(vertCount);
  const outPos: number[] = [];

  for (let v = 0; v < vertCount; v += 1) {
    const x = positions[v * 3] ?? 0;
    const y = positions[v * 3 + 1] ?? 0;
    const z = positions[v * 3 + 2] ?? 0;
    const key = `${String(quantizeCoord(x, invTol))}|${String(quantizeCoord(y, invTol))}|${String(quantizeCoord(z, invTol))}`;
    let idx = vertMap.get(key);
    if (idx === undefined) {
      idx = outPos.length / 3;
      vertMap.set(key, idx);
      outPos.push(x, y, z);
    }
    remap[v] = idx;
  }

  const outIdx: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = remap[indices[t] ?? 0] ?? 0;
    const b = remap[indices[t + 1] ?? 0] ?? 0;
    const c = remap[indices[t + 2] ?? 0] ?? 0;
    if (a === b || b === c || c === a) continue;
    outIdx.push(a, b, c);
  }

  return {
    positions: new Float32Array(outPos),
    indices: new Uint32Array(outIdx),
    triangleCount: Math.floor(outIdx.length / 3),
  };
}

/** Computes signed volume, boundary edges, and non-manifold edges on a triangle mesh. */
export function inspectTriangleMeshWatertight(
  positions: Float32Array,
  indices: Uint32Array,
  weldTolMm = 1e-4,
): MeshWatertightReport {
  const welded = weldTriangleMesh(positions, indices, weldTolMm);
  const edgeCounts = new Map<string, number>();
  let signedVol6 = 0;

  for (let t = 0; t + 2 < welded.indices.length; t += 3) {
    const ia = welded.indices[t] ?? 0;
    const ib = welded.indices[t + 1] ?? 0;
    const ic = welded.indices[t + 2] ?? 0;
    for (const [u, v] of [
      [ia, ib],
      [ib, ic],
      [ic, ia],
    ] as const) {
      const k = edgeKey(u, v);
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
    }
    const ax = welded.positions[ia * 3] ?? 0;
    const ay = welded.positions[ia * 3 + 1] ?? 0;
    const az = welded.positions[ia * 3 + 2] ?? 0;
    const bx = welded.positions[ib * 3] ?? 0;
    const by = welded.positions[ib * 3 + 1] ?? 0;
    const bz = welded.positions[ib * 3 + 2] ?? 0;
    const cx = welded.positions[ic * 3] ?? 0;
    const cy = welded.positions[ic * 3 + 1] ?? 0;
    const cz = welded.positions[ic * 3 + 2] ?? 0;
    signedVol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }

  let boundaryEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  for (const count of edgeCounts.values()) {
    if (count === 1) boundaryEdgeCount += 1;
    else if (count > 2) nonManifoldEdgeCount += 1;
  }
  const triangleCount = welded.triangleCount;
  return {
    watertight: triangleCount > 0 && boundaryEdgeCount === 0 && nonManifoldEdgeCount === 0,
    boundaryEdgeCount,
    nonManifoldEdgeCount,
    triangleCount,
    signedVolumeMm3: signedVol6 / 6,
  };
}

/** Transforms scan mesh vertices into world millimetres using its transform and optional scaleFactor. */
export function applyScanTransformToPositions(
  positions: Float32Array,
  transform?: ScanTransform,
  scaleFactor = 1,
): Float32Array {
  const safeScale = Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
  const base =
    Math.abs(safeScale - 1) <= 1e-9
      ? positions
      : Float32Array.from(positions, (v) => v * safeScale);
  return transformPositionsByScan(base, transform);
}

function rotateEulerXyz(v: Vec3, deg: Vec3): Vec3 {
  const rx = (deg.x * Math.PI) / 180;
  const ry = (deg.y * Math.PI) / 180;
  const rz = (deg.z * Math.PI) / 180;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const y1 = v.y * cx - v.z * sx;
  const z1 = v.y * sx + v.z * cx;
  const x2 = v.x * cy + z1 * sy;
  const z2 = -v.x * sy + z1 * cy;
  const x3 = x2 * cz - y1 * sz;
  const y3 = x2 * sz + y1 * cz;
  return { x: x3, y: y3, z: z2 };
}

/** Applies a sequence of `MoveFeature` transforms (scale -> rotate XYZ around pivot -> translate) to vertices. */
export function applySolidMovesToPositions(
  positions: Float32Array,
  moves: readonly MoveFeature[],
): Float32Array {
  if (moves.length === 0) return new Float32Array(positions);
  const out = new Float32Array(positions);
  for (const move of moves) {
    if (move.suppressed) continue;
    const pivot = move.pivotMm ?? { x: 0, y: 0, z: 0 };
    const scale = move.scale ?? { x: 1, y: 1, z: 1 };
    const rot = move.rotationDeg ?? { x: 0, y: 0, z: 0 };
    const hasRot = Math.abs(rot.x) > 1e-9 || Math.abs(rot.y) > 1e-9 || Math.abs(rot.z) > 1e-9;
    for (let i = 0; i + 2 < out.length; i += 3) {
      let lx = ((out[i] ?? 0) - pivot.x) * scale.x;
      let ly = ((out[i + 1] ?? 0) - pivot.y) * scale.y;
      let lz = ((out[i + 2] ?? 0) - pivot.z) * scale.z;
      if (hasRot) {
        const r = rotateEulerXyz({ x: lx, y: ly, z: lz }, rot);
        lx = r.x;
        ly = r.y;
        lz = r.z;
      }
      out[i] = lx + pivot.x + move.deltaMm.x;
      out[i + 1] = ly + pivot.y + move.deltaMm.y;
      out[i + 2] = lz + pivot.z + move.deltaMm.z;
    }
  }
  return out;
}

function computeAreaWeightedVertexNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const ia = indices[t] ?? 0;
    const ib = indices[t + 1] ?? 0;
    const ic = indices[t + 2] ?? 0;
    const ax = positions[ia * 3] ?? 0;
    const ay = positions[ia * 3 + 1] ?? 0;
    const az = positions[ia * 3 + 2] ?? 0;
    const e1x = (positions[ib * 3] ?? 0) - ax;
    const e1y = (positions[ib * 3 + 1] ?? 0) - ay;
    const e1z = (positions[ib * 3 + 2] ?? 0) - az;
    const e2x = (positions[ic * 3] ?? 0) - ax;
    const e2y = (positions[ic * 3 + 1] ?? 0) - ay;
    const e2z = (positions[ic * 3 + 2] ?? 0) - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const v of [ia, ib, ic]) {
      normals[v * 3] = (normals[v * 3] ?? 0) + nx;
      normals[v * 3 + 1] = (normals[v * 3 + 1] ?? 0) + ny;
      normals[v * 3 + 2] = (normals[v * 3 + 2] ?? 0) + nz;
    }
  }
  for (let v = 0; v + 2 < normals.length; v += 3) {
    const x = normals[v] ?? 0;
    const y = normals[v + 1] ?? 0;
    const z = normals[v + 2] ?? 0;
    const len = Math.hypot(x, y, z);
    if (len > 1e-12) {
      normals[v] = x / len;
      normals[v + 1] = y / len;
      normals[v + 2] = z / len;
    }
  }
  return normals;
}

/**
 * Offsets a watertight triangle mesh outward along welded area-weighted smooth normals
 * for clearance cuts (e.g. +0.20 mm per side), counting any inverted triangles.
 */
export function offsetWatertightMeshOutward(
  positions: Float32Array,
  indices: Uint32Array,
  clearanceMm: number,
): OffsetMeshResult {
  const welded = weldTriangleMesh(positions, indices);
  if (Math.abs(clearanceMm) <= 1e-9) {
    return {
      positions: welded.positions,
      indices: welded.indices,
      invertedTriangleCount: 0,
    };
  }
  const report = inspectTriangleMeshWatertight(welded.positions, welded.indices);
  const sign = report.signedVolumeMm3 < 0 ? -1 : 1;
  const normals = computeAreaWeightedVertexNormals(welded.positions, welded.indices);
  const displaced = new Float32Array(welded.positions.length);
  for (let i = 0; i < displaced.length; i += 1) {
    displaced[i] = (welded.positions[i] ?? 0) + (normals[i] ?? 0) * (clearanceMm * sign);
  }
  let invertedTriangleCount = 0;
  for (let t = 0; t + 2 < welded.indices.length; t += 3) {
    const ia = welded.indices[t] ?? 0;
    const ib = welded.indices[t + 1] ?? 0;
    const ic = welded.indices[t + 2] ?? 0;
    const dotOf = (arr: Float32Array): readonly [number, number, number] => {
      const ax = arr[ia * 3] ?? 0;
      const ay = arr[ia * 3 + 1] ?? 0;
      const az = arr[ia * 3 + 2] ?? 0;
      const e1x = (arr[ib * 3] ?? 0) - ax;
      const e1y = (arr[ib * 3 + 1] ?? 0) - ay;
      const e1z = (arr[ib * 3 + 2] ?? 0) - az;
      const e2x = (arr[ic * 3] ?? 0) - ax;
      const e2y = (arr[ic * 3 + 1] ?? 0) - ay;
      const e2z = (arr[ic * 3 + 2] ?? 0) - az;
      return [e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x];
    };
    const n0 = dotOf(welded.positions);
    const n1 = dotOf(displaced);
    if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0) invertedTriangleCount += 1;
  }
  return { positions: displaced, indices: welded.indices, invertedTriangleCount };
}

function computeMeanSurfaceNormal(
  positions: Float32Array,
  indices: Uint32Array,
  flipDirection: boolean,
): readonly [number, number, number] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const ia = indices[t] ?? 0;
    const ib = indices[t + 1] ?? 0;
    const ic = indices[t + 2] ?? 0;
    const ax = positions[ia * 3] ?? 0;
    const ay = positions[ia * 3 + 1] ?? 0;
    const az = positions[ia * 3 + 2] ?? 0;
    const e1x = (positions[ib * 3] ?? 0) - ax;
    const e1y = (positions[ib * 3 + 1] ?? 0) - ay;
    const e1z = (positions[ib * 3 + 2] ?? 0) - az;
    const e2x = (positions[ic * 3] ?? 0) - ax;
    const e2y = (positions[ic * 3 + 1] ?? 0) - ay;
    const e2z = (positions[ic * 3 + 2] ?? 0) - az;
    sx += e1y * e2z - e1z * e2y;
    sy += e1z * e2x - e1x * e2z;
    sz += e1x * e2y - e1y * e2x;
  }
  const len = Math.hypot(sx, sy, sz);
  const s = flipDirection ? -1 : 1;
  return len > 1e-12 ? [(sx / len) * s, (sy / len) * s, (sz / len) * s] : [0, 0, s];
}

function stitchExtrudedWalls(indices: Uint32Array, vCount: number): number[] {
  const directed = new Map<string, { readonly u: number; readonly v: number; count: number }>();
  const outIdx: number[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t] ?? 0;
    const b = indices[t + 1] ?? 0;
    const c = indices[t + 2] ?? 0;
    outIdx.push(a, c, b, vCount + a, vCount + b, vCount + c);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = `${String(u)}->${String(v)}`;
      const existing = directed.get(k);
      if (existing) existing.count += 1;
      else directed.set(k, { u, v, count: 1 });
    }
  }
  for (const edge of directed.values()) {
    const opp = directed.get(`${String(edge.v)}->${String(edge.u)}`);
    if (!opp || opp.count < edge.count) {
      outIdx.push(edge.u, edge.v, vCount + edge.v, edge.u, vCount + edge.v, vCount + edge.u);
    }
  }
  return outIdx;
}

/**
 * Extrudes an open scan surface along its mean normal and stitches boundary walls
 * into a guaranteed closed, watertight cutter mesh (positive signed volume).
 */
export function buildClosedCutterFromOpenMesh(
  positions: Float32Array,
  indices: Uint32Array,
  thicknessMm: number,
  flipDirection = false,
): WeldedTriangleMesh {
  const safeThickness = Math.max(0.1, thicknessMm);
  const welded = weldTriangleMesh(positions, indices);
  const vCount = Math.floor(welded.positions.length / 3);
  if (vCount === 0 || welded.triangleCount === 0) return welded;

  const [nx, ny, nz] = computeMeanSurfaceNormal(welded.positions, welded.indices, flipDirection);
  const outPos = new Float32Array(vCount * 2 * 3);
  outPos.set(welded.positions, 0);
  for (let v = 0; v < vCount; v += 1) {
    const dst = (vCount + v) * 3;
    outPos[dst] = (welded.positions[v * 3] ?? 0) + nx * safeThickness;
    outPos[dst + 1] = (welded.positions[v * 3 + 1] ?? 0) + ny * safeThickness;
    outPos[dst + 2] = (welded.positions[v * 3 + 2] ?? 0) + nz * safeThickness;
  }

  const outIdx = stitchExtrudedWalls(welded.indices, vCount);
  let finalIndices = new Uint32Array(outIdx);
  if (inspectTriangleMeshWatertight(outPos, finalIndices).signedVolumeMm3 < 0) {
    finalIndices = new Uint32Array(outIdx.length);
    for (let t = 0; t + 2 < outIdx.length; t += 3) {
      finalIndices[t] = outIdx[t] ?? 0;
      finalIndices[t + 1] = outIdx[t + 2] ?? 0;
      finalIndices[t + 2] = outIdx[t + 1] ?? 0;
    }
  }
  return {
    positions: outPos,
    indices: finalIndices,
    triangleCount: Math.floor(finalIndices.length / 3),
  };
}

/** Routes B-rep + B-rep with zero clearance to native OCCT; everything else uses hybrid mesh worker. */
export function classifyBooleanRoute(
  target: HybridBooleanBodyRef | null,
  tool: HybridBooleanBodyRef | null,
  clearanceMm: number,
): HybridBooleanRoute {
  if (
    target?.kind === 'brep' &&
    tool?.kind === 'brep' &&
    (!Number.isFinite(clearanceMm) || clearanceMm <= 0)
  ) {
    return 'brep-native';
  }
  return 'hybrid-mesh';
}
