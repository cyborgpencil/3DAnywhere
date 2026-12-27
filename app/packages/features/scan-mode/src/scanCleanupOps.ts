import type { BasePlaneName, Vec3 } from '@3da/core';
import { compactIndexedMesh } from './scanMeshopt';
import { buildPointCloudData } from './scanParsers';
import { findConnectedComponents } from './scanRegionSelect';
import type { ScanPointCloudData } from './scanTypes';

export type ScanFragmentMarker = {
  readonly id: number;
  readonly positionMm: Vec3;
  readonly triCount: number;
  readonly label: string;
};

export type ScanFragmentDetection = {
  readonly fragmentCount: number;
  readonly triangleIndices: readonly number[];
  readonly markers: readonly ScanFragmentMarker[];
};

export type ScanClipResult = {
  readonly cloud: ScanPointCloudData;
  readonly clippedTriangles: number;
};

export type ScanDeleteResult = {
  readonly cloud: ScanPointCloudData;
  readonly removedTriangles: number;
};

export type ScanRemoveFragmentsResult = {
  readonly cloud: ScanPointCloudData;
  readonly removedFragments: number;
  readonly removedTriangles: number;
};

function planeCoord(x: number, y: number, z: number, axis: BasePlaneName): number {
  if (axis === 'XY') return z;
  if (axis === 'XZ') return y;
  return x;
}

/** Deletes `selectedTriangles` from a mesh cloud, compacts unused vertices, and recomputes bounds. */
export function deleteSelectedTriangles(
  cloud: ScanPointCloudData,
  selectedTriangles: readonly number[],
): ScanDeleteResult {
  if (!cloud.mesh || selectedTriangles.length === 0) {
    return { cloud, removedTriangles: 0 };
  }
  const drop = new Set(selectedTriangles);
  const srcIdx = cloud.mesh.indices;
  const triCount = Math.floor(srcIdx.length / 3);
  const kept: number[] = [];
  let removed = 0;
  for (let t = 0; t < triCount; t += 1) {
    if (drop.has(t)) {
      removed += 1;
      continue;
    }
    kept.push(srcIdx[t * 3] ?? 0, srcIdx[t * 3 + 1] ?? 0, srcIdx[t * 3 + 2] ?? 0);
  }
  if (removed === 0 || kept.length === 0) {
    return { cloud, removedTriangles: 0 };
  }
  const nextMesh = compactIndexedMesh(cloud.mesh.positions, new Uint32Array(kept));
  return {
    cloud: buildPointCloudData(nextMesh.positions, nextMesh.normals, undefined, nextMesh),
    removedTriangles: removed,
  };
}

function lerpVertex(
  posList: number[],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  da: number,
  db: number,
): number {
  const denom = da - db;
  const t = Math.abs(denom) > 1e-12 ? da / denom : 0.5;
  const idx = posList.length / 3;
  posList.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  return idx;
}

function pushVertexCopy(posList: number[], p: readonly [number, number, number]): number {
  const idx = posList.length / 3;
  posList.push(p[0], p[1], p[2]);
  return idx;
}

function clipSingleTriangle(
  posList: number[],
  outIdx: number[],
  verts: readonly (readonly [number, number, number])[],
  dists: readonly number[],
): number {
  const insideIdx: number[] = [];
  const outsideIdx: number[] = [];
  for (let i = 0; i < 3; i += 1) {
    if ((dists[i] ?? 0) >= 0) insideIdx.push(i);
    else outsideIdx.push(i);
  }
  if (insideIdx.length === 0) return 1;
  if (insideIdx.length === 3) {
    const v0 = verts[0];
    const v1 = verts[1];
    const v2 = verts[2];
    if (v0 && v1 && v2) {
      outIdx.push(
        pushVertexCopy(posList, v0),
        pushVertexCopy(posList, v1),
        pushVertexCopy(posList, v2),
      );
    }
    return 0;
  }
  if (insideIdx.length === 1) {
    const i0 = insideIdx[0] ?? 0;
    const o1 = (i0 + 1) % 3;
    const o2 = (i0 + 2) % 3;
    const v0 = verts[i0];
    const v1 = verts[o1];
    const v2 = verts[o2];
    if (v0 && v1 && v2) {
      const p0 = pushVertexCopy(posList, v0);
      const p1 = lerpVertex(posList, v0, v1, dists[i0] ?? 0, dists[o1] ?? 0);
      const p2 = lerpVertex(posList, v0, v2, dists[i0] ?? 0, dists[o2] ?? 0);
      outIdx.push(p0, p1, p2);
    }
    return 0;
  }
  const o0 = outsideIdx[0] ?? 0;
  const i1 = (o0 + 1) % 3;
  const i2 = (o0 + 2) % 3;
  const vo = verts[o0];
  const v1 = verts[i1];
  const v2 = verts[i2];
  if (vo && v1 && v2) {
    const p1 = pushVertexCopy(posList, v1);
    const p2 = pushVertexCopy(posList, v2);
    const m1 = lerpVertex(posList, v1, vo, dists[i1] ?? 0, dists[o0] ?? 0);
    const m2 = lerpVertex(posList, v2, vo, dists[i2] ?? 0, dists[o0] ?? 0);
    outIdx.push(p1, p2, m2, p1, m2, m1);
  }
  return 0;
}

/**
 * Clips a scan mesh against a world plane (`XY`/`XZ`/`YZ` at `offsetMm`), splitting crossing
 * triangles cleanly along the plane and compacting unused vertices.
 */
export function clipMeshByPlane(
  cloud: ScanPointCloudData,
  axis: BasePlaneName,
  offsetMm: number,
  keepSide: 'positive' | 'negative',
): ScanClipResult {
  if (!cloud.mesh) return { cloud, clippedTriangles: 0 };
  const { positions, indices } = cloud.mesh;
  const sign = keepSide === 'positive' ? 1 : -1;
  const triCount = Math.floor(indices.length / 3);
  const posList: number[] = [];
  const outIdx: number[] = [];
  let clipped = 0;

  for (let t = 0; t < triCount; t += 1) {
    const ia = (indices[t * 3] ?? 0) * 3;
    const ib = (indices[t * 3 + 1] ?? 0) * 3;
    const ic = (indices[t * 3 + 2] ?? 0) * 3;
    const va: readonly [number, number, number] = [
      positions[ia] ?? 0,
      positions[ia + 1] ?? 0,
      positions[ia + 2] ?? 0,
    ];
    const vb: readonly [number, number, number] = [
      positions[ib] ?? 0,
      positions[ib + 1] ?? 0,
      positions[ib + 2] ?? 0,
    ];
    const vc: readonly [number, number, number] = [
      positions[ic] ?? 0,
      positions[ic + 1] ?? 0,
      positions[ic + 2] ?? 0,
    ];
    const da = (planeCoord(va[0], va[1], va[2], axis) - offsetMm) * sign;
    const db = (planeCoord(vb[0], vb[1], vb[2], axis) - offsetMm) * sign;
    const dc = (planeCoord(vc[0], vc[1], vc[2], axis) - offsetMm) * sign;
    clipped += clipSingleTriangle(posList, outIdx, [va, vb, vc], [da, db, dc]);
  }
  if (outIdx.length < 3) return { cloud, clippedTriangles: 0 };
  const nextMesh = compactIndexedMesh(new Float32Array(posList), new Uint32Array(outIdx));
  return {
    cloud: buildPointCloudData(nextMesh.positions, nextMesh.normals, undefined, nextMesh),
    clippedTriangles: clipped,
  };
}

/** Detects floating disconnected debris components up to `maxTriCount`, preserving the largest body. */
export function detectFloatingFragments(
  positions: Float32Array,
  indices: Uint32Array,
  maxTriCount: number,
): ScanFragmentDetection {
  const comps = findConnectedComponents(positions, indices);
  if (comps.length <= 1) {
    return { fragmentCount: 0, triangleIndices: [], markers: [] };
  }
  const threshold = Math.max(1, Math.floor(maxTriCount));
  const tris: number[] = [];
  const markers: ScanFragmentMarker[] = [];
  for (let i = 1; i < comps.length; i += 1) {
    const comp = comps[i];
    if (!comp || comp.triangleIndices.length > threshold) continue;
    tris.push(...comp.triangleIndices);
    markers.push({
      id: markers.length,
      positionMm: comp.centroidMm,
      triCount: comp.triangleIndices.length,
      label: `F${String(markers.length + 1)}`,
    });
  }
  return {
    fragmentCount: markers.length,
    triangleIndices: tris.sort((a, b) => a - b),
    markers,
  };
}

/** Removes all floating disconnected fragments with `<= maxTriCount` triangles. */
export function removeFloatingFragments(
  cloud: ScanPointCloudData,
  maxTriCount: number,
): ScanRemoveFragmentsResult {
  if (!cloud.mesh) {
    return { cloud, removedFragments: 0, removedTriangles: 0 };
  }
  const det = detectFloatingFragments(cloud.mesh.positions, cloud.mesh.indices, maxTriCount);
  if (det.fragmentCount === 0) {
    return { cloud, removedFragments: 0, removedTriangles: 0 };
  }
  const res = deleteSelectedTriangles(cloud, det.triangleIndices);
  return {
    cloud: res.cloud,
    removedFragments: det.fragmentCount,
    removedTriangles: res.removedTriangles,
  };
}
