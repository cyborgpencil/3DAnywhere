import type { KernelMeshFaceGroup } from '../protocol/types';

/** Worker-prepared indexed mesh buffers ready for zero-copy GPU attribute upload. */
export type PreparedWorkerMesh = {
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexFaceIds: Float32Array;
};

export type WorkerMeshPrepInput = {
  readonly positionsMm: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly faceGroups?:
    readonly Pick<KernelMeshFaceGroup, 'start' | 'count' | 'faceId'>[] | undefined;
};

/** Returns true when `normals` matches `expectedLength` and contains at least one non-zero component. */
export function hasValidNormals(normals: Float32Array, expectedLength: number): boolean {
  if (normals.length !== expectedLength) return false;
  const limit = Math.min(normals.length, 30);
  for (let i = 0; i < limit; i += 1) {
    if ((normals[i] ?? 0) !== 0) return true;
  }
  return false;
}

/** Computes area-weighted unit vertex normals in a worker without Three.js dependencies. */
export function computeSmoothVertexNormals(
  positionsMm: Float32Array,
  indices: Uint32Array,
): Float32Array {
  const out = new Float32Array(positionsMm.length);
  const vertCount = Math.floor(positionsMm.length / 3);
  for (let k = 0; k + 2 < indices.length; k += 3) {
    const ia = indices[k] ?? 0;
    const ib = indices[k + 1] ?? 0;
    const ic = indices[k + 2] ?? 0;
    if (ia >= vertCount || ib >= vertCount || ic >= vertCount) continue;
    const a = ia * 3;
    const b = ib * 3;
    const c = ic * 3;
    const ax = positionsMm[a] ?? 0;
    const ay = positionsMm[a + 1] ?? 0;
    const az = positionsMm[a + 2] ?? 0;
    const abx = (positionsMm[b] ?? 0) - ax;
    const aby = (positionsMm[b + 1] ?? 0) - ay;
    const abz = (positionsMm[b + 2] ?? 0) - az;
    const acx = (positionsMm[c] ?? 0) - ax;
    const acy = (positionsMm[c + 1] ?? 0) - ay;
    const acz = (positionsMm[c + 2] ?? 0) - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    out[a] = (out[a] ?? 0) + nx;
    out[a + 1] = (out[a + 1] ?? 0) + ny;
    out[a + 2] = (out[a + 2] ?? 0) + nz;
    out[b] = (out[b] ?? 0) + nx;
    out[b + 1] = (out[b + 1] ?? 0) + ny;
    out[b + 2] = (out[b + 2] ?? 0) + nz;
    out[c] = (out[c] ?? 0) + nx;
    out[c + 1] = (out[c + 1] ?? 0) + ny;
    out[c + 2] = (out[c + 2] ?? 0) + nz;
  }
  for (let i = 0; i + 2 < out.length; i += 3) {
    const x = out[i] ?? 0;
    const y = out[i + 1] ?? 0;
    const z = out[i + 2] ?? 0;
    const lenSq = x * x + y * y + z * z;
    if (lenSq > 1e-24) {
      const invLen = 1 / Math.sqrt(lenSq);
      out[i] = x * invLen;
      out[i + 1] = y * invLen;
      out[i + 2] = z * invLen;
    } else {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 1;
    }
  }
  return out;
}

/** Builds a triangle-to-face lookup table from sorted or unsorted `faceGroups`. */
export function buildTriangleFaceIds(
  triCount: number,
  faceGroups: readonly Pick<KernelMeshFaceGroup, 'start' | 'count' | 'faceId'>[] | undefined,
): Int32Array {
  const triFaceId = new Int32Array(triCount).fill(-1);
  if (!faceGroups) return triFaceId;
  for (const group of faceGroups) {
    const end = Math.min(triCount, group.start + group.count);
    for (let t = Math.max(0, group.start); t < end; t += 1) {
      triFaceId[t] = group.faceId;
    }
  }
  return triFaceId;
}

function collectSeamDuplicates(
  indices: Uint32Array,
  baseVertCount: number,
  triFaceId: Int32Array,
  firstFace: Int32Array,
): {
  readonly outIndices: Uint32Array;
  readonly extraSrc: number[];
  readonly extraFace: number[];
} {
  const outIndices = new Uint32Array(indices.length);
  const seamMap = new Map<number, Map<number, number>>();
  const extraSrc: number[] = [];
  const extraFace: number[] = [];
  let nextIdx = baseVertCount;

  for (let k = 0; k < indices.length; k += 1) {
    const vi = indices[k] ?? 0;
    const fid = triFaceId[Math.floor(k / 3)] ?? -1;
    if (vi < baseVertCount) {
      if (firstFace[vi] === -2) {
        firstFace[vi] = fid;
        outIndices[k] = vi;
        continue;
      }
      if (firstFace[vi] === fid) {
        outIndices[k] = vi;
        continue;
      }
    }
    let byFace = seamMap.get(vi);
    if (byFace === undefined) {
      byFace = new Map<number, number>();
      seamMap.set(vi, byFace);
    }
    let mapped = byFace.get(fid);
    if (mapped === undefined) {
      mapped = nextIdx;
      nextIdx += 1;
      byFace.set(fid, mapped);
      extraSrc.push(vi);
      extraFace.push(fid);
    }
    outIndices[k] = mapped;
  }
  return { outIndices, extraSrc, extraFace };
}

function splitSeamVerticesTyped(
  positionsMm: Float32Array,
  normals: Float32Array,
  indices: Uint32Array,
  triFaceId: Int32Array,
  firstFace: Int32Array,
): PreparedWorkerMesh {
  const baseVertCount = Math.floor(positionsMm.length / 3);
  const { outIndices, extraSrc, extraFace } = collectSeamDuplicates(
    indices,
    baseVertCount,
    triFaceId,
    firstFace,
  );
  const totalVerts = baseVertCount + extraSrc.length;
  const outPositions = new Float32Array(totalVerts * 3);
  outPositions.set(positionsMm);
  const vertexFaceIds = new Float32Array(totalVerts);
  for (let v = 0; v < baseVertCount; v += 1) {
    const f = firstFace[v] ?? -2;
    vertexFaceIds[v] = f === -2 ? -1 : f;
  }
  const useSourceNormals = hasValidNormals(normals, positionsMm.length);
  const outNormals = useSourceNormals ? new Float32Array(totalVerts * 3) : null;
  if (outNormals) outNormals.set(normals);

  for (let e = 0; e < extraSrc.length; e += 1) {
    const src = (extraSrc[e] ?? 0) * 3;
    const dstVert = baseVertCount + e;
    const dst = dstVert * 3;
    outPositions[dst] = positionsMm[src] ?? 0;
    outPositions[dst + 1] = positionsMm[src + 1] ?? 0;
    outPositions[dst + 2] = positionsMm[src + 2] ?? 0;
    vertexFaceIds[dstVert] = extraFace[e] ?? -1;
    if (outNormals) {
      outNormals[dst] = normals[src] ?? 0;
      outNormals[dst + 1] = normals[src + 1] ?? 0;
      outNormals[dst + 2] = normals[src + 2] ?? 0;
    }
  }

  return {
    positionsMm: outPositions,
    normals: outNormals ?? computeSmoothVertexNormals(outPositions, outIndices),
    indices: outIndices,
    vertexFaceIds,
  };
}

/**
 * Splits multi-face seam vertices and ensures unit vertex normals in the worker
 * so the main-thread renderer can upload buffers directly.
 */
export function prepareWorkerMesh(input: WorkerMeshPrepInput): PreparedWorkerMesh {
  const { positionsMm, normals, indices, faceGroups } = input;
  const vertCount = Math.floor(positionsMm.length / 3);
  const triCount = Math.floor(indices.length / 3);
  if (!faceGroups || faceGroups.length === 0) {
    const ensuredNormals = hasValidNormals(normals, positionsMm.length)
      ? normals
      : computeSmoothVertexNormals(positionsMm, indices);
    return {
      positionsMm,
      normals: ensuredNormals,
      indices,
      vertexFaceIds: new Float32Array(vertCount).fill(-1),
    };
  }

  const triFaceId = buildTriangleFaceIds(triCount, faceGroups);
  const firstFace = new Int32Array(vertCount).fill(-2);
  let hasSeam = false;
  for (let k = 0; k < triCount * 3; k += 1) {
    const vi = indices[k] ?? 0;
    if (vi >= vertCount) continue;
    const fid = triFaceId[Math.floor(k / 3)] ?? -1;
    if (firstFace[vi] === -2) firstFace[vi] = fid;
    else if (firstFace[vi] !== fid) {
      hasSeam = true;
      break;
    }
  }
  if (!hasSeam) {
    const vertexFaceIds = new Float32Array(vertCount);
    for (let v = 0; v < vertCount; v += 1) {
      const f = firstFace[v] ?? -2;
      vertexFaceIds[v] = f === -2 ? -1 : f;
    }
    const ensuredNormals = hasValidNormals(normals, positionsMm.length)
      ? normals
      : computeSmoothVertexNormals(positionsMm, indices);
    return { positionsMm, normals: ensuredNormals, indices, vertexFaceIds };
  }
  return splitSeamVerticesTyped(positionsMm, normals, indices, triFaceId, firstFace);
}
