import { SCAN_ORIGINAL_MAX_POINTS } from '@3da/core';
import type { ScanMeshData } from './scanTypes';

const ASCII_STL_HEADER = 'solid';
const WELD_QUANT = 10_000;

/** Computes area-weighted unit vertex normals for an indexed triangle mesh. */
export function computeMeshVertexNormals(
  positions: Float32Array,
  indices: Uint32Array,
): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = (indices[t] ?? 0) * 3;
    const b = (indices[t + 1] ?? 0) * 3;
    const c = (indices[t + 2] ?? 0) * 3;
    const abx = (positions[b] ?? 0) - (positions[a] ?? 0);
    const aby = (positions[b + 1] ?? 0) - (positions[a + 1] ?? 0);
    const abz = (positions[b + 2] ?? 0) - (positions[a + 2] ?? 0);
    const acx = (positions[c] ?? 0) - (positions[a] ?? 0);
    const acy = (positions[c + 1] ?? 0) - (positions[a + 1] ?? 0);
    const acz = (positions[c + 2] ?? 0) - (positions[a + 2] ?? 0);
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[a] = (normals[a] ?? 0) + nx;
    normals[a + 1] = (normals[a + 1] ?? 0) + ny;
    normals[a + 2] = (normals[a + 2] ?? 0) + nz;
    normals[b] = (normals[b] ?? 0) + nx;
    normals[b + 1] = (normals[b + 1] ?? 0) + ny;
    normals[b + 2] = (normals[b + 2] ?? 0) + nz;
    normals[c] = (normals[c] ?? 0) + nx;
    normals[c + 1] = (normals[c + 1] ?? 0) + ny;
    normals[c + 2] = (normals[c + 2] ?? 0) + nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i] ?? 0, normals[i + 1] ?? 0, normals[i + 2] ?? 0) || 1;
    normals[i] = (normals[i] ?? 0) / len;
    normals[i + 1] = (normals[i + 1] ?? 0) / len;
    normals[i + 2] = (normals[i + 2] ?? 1) / len;
  }
  return normals;
}

function isBinaryStl(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 84) return false;
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 80));
  if (!header.trimStart().toLowerCase().startsWith(ASCII_STL_HEADER)) return true;
  if (header.includes('\0')) return true;
  const triCount = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    80,
    true,
  );
  return 84 + triCount * 50 === bytes.byteLength;
}

/** Public sniff helper used by format auto-detection when filename extension is missing. */
export function looksLikeStlBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 15) return false;
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 80));
  if (head.trimStart().toLowerCase().startsWith(ASCII_STL_HEADER)) return true;
  if (bytes.byteLength >= 84) {
    const triCount = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
      80,
      true,
    );
    return triCount > 0 && 84 + triCount * 50 === bytes.byteLength;
  }
  return false;
}

function vertexWeldKey(x: number, y: number, z: number): string {
  return `${String(Math.round(x * WELD_QUANT))},${String(Math.round(y * WELD_QUANT))},${String(Math.round(z * WELD_QUANT))}`;
}

function parseBinaryStlToMesh(bytes: Uint8Array, scaleMm: number): ScanMeshData {
  if (bytes.byteLength < 84) throw new Error('STL file is truncated.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triCount = view.getUint32(80, true);
  if (triCount === 0) throw new Error('STL file contains zero triangles.');
  if (triCount > SCAN_ORIGINAL_MAX_POINTS) {
    throw new Error(
      `STL exceeds ${SCAN_ORIGINAL_MAX_POINTS.toLocaleString('en-US')} triangle limit.`,
    );
  }
  if (bytes.byteLength < 84 + triCount * 50) {
    throw new Error('Binary STL file is shorter than its triangle count.');
  }
  const weldMap = new Map<string, number>();
  const posList: number[] = [];
  const indices = new Uint32Array(triCount * 3);
  let off = 84;
  let outTri = 0;

  for (let t = 0; t < triCount; t += 1) {
    off += 12; // Skip facet normal; recompute smooth normals after welding.
    const triIdx: [number, number, number] = [0, 0, 0];
    let valid = true;
    for (let v = 0; v < 3; v += 1) {
      const x = view.getFloat32(off, true) * scaleMm;
      const y = view.getFloat32(off + 4, true) * scaleMm;
      const z = view.getFloat32(off + 8, true) * scaleMm;
      off += 12;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        valid = false;
        continue;
      }
      const key = vertexWeldKey(x, y, z);
      let idx = weldMap.get(key);
      if (idx === undefined) {
        idx = posList.length / 3;
        weldMap.set(key, idx);
        posList.push(x, y, z);
      }
      triIdx[v] = idx;
    }
    off += 2; // Attribute byte count.
    if (valid && triIdx[0] !== triIdx[1] && triIdx[1] !== triIdx[2] && triIdx[2] !== triIdx[0]) {
      indices[outTri * 3] = triIdx[0];
      indices[outTri * 3 + 1] = triIdx[1];
      indices[outTri * 3 + 2] = triIdx[2];
      outTri += 1;
    }
  }
  if (outTri === 0) throw new Error('STL file contains zero valid triangles.');
  const positions = new Float32Array(posList);
  const trimmedIdx = outTri === triCount ? indices : indices.slice(0, outTri * 3);
  return {
    positions,
    indices: trimmedIdx,
    normals: computeMeshVertexNormals(positions, trimmedIdx),
  };
}

function parseAsciiStlToMesh(bytes: Uint8Array, scaleMm: number): ScanMeshData {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const pattern =
    /vertex\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/gi;
  const weldMap = new Map<string, number>();
  const posList: number[] = [];
  const idxList: number[] = [];
  let triIdx: number[] = [];
  let match = pattern.exec(text);
  while (match) {
    const x = Number.parseFloat(match[1] ?? '') * scaleMm;
    const y = Number.parseFloat(match[2] ?? '') * scaleMm;
    const z = Number.parseFloat(match[3] ?? '') * scaleMm;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error('ASCII STL file contains a non-numeric vertex.');
    }
    const key = vertexWeldKey(x, y, z);
    let idx = weldMap.get(key);
    if (idx === undefined) {
      idx = posList.length / 3;
      if (idx >= SCAN_ORIGINAL_MAX_POINTS) {
        throw new Error(
          `STL exceeds ${SCAN_ORIGINAL_MAX_POINTS.toLocaleString('en-US')} vertex limit.`,
        );
      }
      weldMap.set(key, idx);
      posList.push(x, y, z);
    }
    triIdx.push(idx);
    if (triIdx.length === 3) {
      const [a, b, c] = triIdx;
      if (a !== undefined && b !== undefined && c !== undefined && a !== b && b !== c && c !== a) {
        idxList.push(a, b, c);
      }
      triIdx = [];
    }
    match = pattern.exec(text);
  }
  if (idxList.length < 3) throw new Error('ASCII STL file contains no valid triangles.');
  const positions = new Float32Array(posList);
  const indices = new Uint32Array(idxList);
  return {
    positions,
    indices,
    normals: computeMeshVertexNormals(positions, indices),
  };
}

/** Parses binary or ASCII STL into a welded indexed ScanMeshData scaled into mm. */
export function parseStlScanMesh(bytes: Uint8Array, scaleMm: number): ScanMeshData {
  return isBinaryStl(bytes)
    ? parseBinaryStlToMesh(bytes, scaleMm)
    : parseAsciiStlToMesh(bytes, scaleMm);
}
