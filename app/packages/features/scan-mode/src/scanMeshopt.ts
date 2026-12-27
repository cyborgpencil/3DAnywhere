import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { computeMeshVertexNormals } from './scanStlParser';
import type { ScanMeshData } from './scanTypes';

export type ScanSimplifyResult = {
  readonly mesh: ScanMeshData;
  readonly achievedError: number;
  readonly usedMeshoptimizer: boolean;
};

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
 * locking to preserve open scan edges. Compacts unused vertices and recomputes normals.
 */
export async function simplifyScanMesh(
  mesh: ScanMeshData,
  targetTriangles: number,
  targetError = 0.05,
): Promise<ScanSimplifyResult> {
  const currentTris = Math.floor(mesh.indices.length / 3);
  const desiredTris = Math.max(4, Math.floor(targetTriangles));
  if (currentTris <= desiredTris) {
    return { mesh, achievedError: 0, usedMeshoptimizer: false };
  }
  await MeshoptSimplifier.ready;
  const targetIndexCount = desiredTris * 3;
  const [simplified, error] = MeshoptSimplifier.simplify(
    mesh.indices,
    mesh.positions,
    3,
    targetIndexCount,
    targetError,
    ['LockBorder'],
  );
  if (simplified.length < 3 || simplified.length >= mesh.indices.length) {
    // Retry with relaxed error bound if LockBorder kept all triangles.
    const [relaxed, relaxedError] = MeshoptSimplifier.simplify(
      mesh.indices,
      mesh.positions,
      3,
      targetIndexCount,
      Math.max(targetError, 0.5),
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
