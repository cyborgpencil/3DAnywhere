import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { DECIMATE_PRESET_RATIO, type ScanDecimatePreset } from './scanCleanupTypes';
import { computeMeshVertexNormals } from './scanStlParser';
import type { ScanMeshData } from './scanTypes';

export { DECIMATE_PRESET_RATIO, type ScanDecimatePreset };

export type ScanDeviationReport = {
  readonly maxErrorMm: number;
  readonly rmsErrorMm: number;
  readonly pctWithinTolerance: number;
  readonly sampleCount: number;
};

export type ScanSimplifyResult = {
  readonly mesh: ScanMeshData;
  readonly achievedError: number;
  readonly usedMeshoptimizer: boolean;
};

function boundingDiagMm(positions: Float32Array): number {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return Math.max(1e-3, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));
}

/** Measures geometric deviation of a simplified mesh against `original` using `three-mesh-bvh`. */
export function measureMeshDeviationMm(
  original: ScanMeshData,
  simplified: ScanMeshData,
  toleranceMm: number,
  maxSamples = 2000,
): ScanDeviationReport {
  const vertCount = Math.floor(simplified.positions.length / 3);
  if (vertCount === 0 || original.indices.length < 3) {
    return { maxErrorMm: 0, rmsErrorMm: 0, pctWithinTolerance: 100, sampleCount: 0 };
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new BufferAttribute(original.positions, 3));
  geom.setIndex(new BufferAttribute(original.indices, 1));
  const bvh = new MeshBVH(geom);
  const step = Math.max(1, Math.floor(vertCount / Math.max(1, maxSamples)));
  const pt = new Vector3();
  const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
  let maxErr = 0;
  let sumSq = 0;
  let within = 0;
  let samples = 0;
  for (let i = 0; i < vertCount; i += step) {
    pt.set(
      simplified.positions[i * 3] ?? 0,
      simplified.positions[i * 3 + 1] ?? 0,
      simplified.positions[i * 3 + 2] ?? 0,
    );
    const hit = bvh.closestPointToPoint(pt, target);
    const dist = hit ? hit.distance : 0;
    if (dist > maxErr) maxErr = dist;
    sumSq += dist * dist;
    if (dist <= toleranceMm) within += 1;
    samples += 1;
  }
  geom.dispose();
  return {
    maxErrorMm: Number(maxErr.toFixed(4)),
    rmsErrorMm: Number(Math.sqrt(sumSq / Math.max(1, samples)).toFixed(4)),
    pctWithinTolerance: Number(((within / Math.max(1, samples)) * 100).toFixed(1)),
    sampleCount: samples,
  };
}

/** Drops unreferenced vertices and recomputes smooth vertex normals after index simplification. */
export function compactIndexedMesh(positions: Float32Array, indices: Uint32Array): ScanMeshData {
  const vertCount = Math.floor(positions.length / 3);
  const remap = new Int32Array(vertCount).fill(-1);
  const outPosList: number[] = [];
  const outIndices = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 1) {
    const oldIdx = indices[i] ?? 0;
    let nextIdx = remap[oldIdx] ?? -1;
    if (nextIdx === -1) {
      nextIdx = outPosList.length / 3;
      remap[oldIdx] = nextIdx;
      const s = oldIdx * 3;
      outPosList.push(positions[s] ?? 0, positions[s + 1] ?? 0, positions[s + 2] ?? 0);
    }
    outIndices[i] = nextIdx;
  }
  const outPos = new Float32Array(outPosList);
  return {
    positions: outPos,
    indices: outIndices,
    normals: computeMeshVertexNormals(outPos, outIndices),
  };
}

/**
 * Simplifies an indexed mesh using `meshoptimizer` (`MeshoptSimplifier.simplify`) with border
 * locking to preserve open scan edges. Optionally bounds relative error using `toleranceMm`.
 */
export async function simplifyScanMesh(
  mesh: ScanMeshData,
  targetTriangles: number,
  targetError = 0.05,
  toleranceMm?: number,
): Promise<ScanSimplifyResult> {
  const currentTris = Math.floor(mesh.indices.length / 3);
  const desiredTris = Math.max(4, Math.floor(targetTriangles));
  if (currentTris <= desiredTris) {
    return { mesh, achievedError: 0, usedMeshoptimizer: false };
  }
  await MeshoptSimplifier.ready;
  const relError =
    toleranceMm !== undefined && toleranceMm > 0
      ? Math.max(1e-4, Math.min(0.5, toleranceMm / boundingDiagMm(mesh.positions)))
      : targetError;
  const targetIndexCount = desiredTris * 3;
  const [simplified, error] = MeshoptSimplifier.simplify(
    mesh.indices,
    mesh.positions,
    3,
    targetIndexCount,
    relError,
    ['LockBorder'],
  );
  if (simplified.length < 3 || simplified.length >= mesh.indices.length) {
    const [relaxed, relaxedError] = MeshoptSimplifier.simplify(
      mesh.indices,
      mesh.positions,
      3,
      targetIndexCount,
      Math.max(relError, toleranceMm !== undefined ? relError : 0.5),
    );
    if (relaxed.length < 3 || relaxed.length >= mesh.indices.length) {
      return { mesh, achievedError: relaxedError, usedMeshoptimizer: true };
    }
    return {
      mesh: compactIndexedMesh(mesh.positions, relaxed),
      achievedError: relaxedError,
      usedMeshoptimizer: true,
    };
  }
  return {
    mesh: compactIndexedMesh(mesh.positions, simplified),
    achievedError: error,
    usedMeshoptimizer: true,
  };
}
