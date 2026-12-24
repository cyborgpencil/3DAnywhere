import type { ImportedMesh } from '../stl/stlCodec';

export type WeldedIndexedMesh = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
};

const WELD_GRID_SCALE = 1e4; // 0.0001 mm (0.1 micron) grid

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Welds duplicate seam vertices (0.1 µm tolerance) and drops degenerate
 * zero-area triangles so indexed mesh exporters (3MF, OBJ) emit manifold
 * topology by raw vertex index without changing geometry.
 */
export function weldIndexedMesh(mesh: ImportedMesh): WeldedIndexedMesh {
  const srcPos = mesh.positionsMm;
  const srcIdx = mesh.indices;
  const srcVertCount = Math.floor(srcPos.length / 3);
  const remap = new Uint32Array(srcVertCount);
  const vertexByKey = new Map<string, number>();
  const outPos: number[] = [];

  for (let i = 0; i < srcVertCount; i += 1) {
    const x = normalizeZero(srcPos[i * 3] ?? 0);
    const y = normalizeZero(srcPos[i * 3 + 1] ?? 0);
    const z = normalizeZero(srcPos[i * 3 + 2] ?? 0);
    const key = `${String(Math.round(x * WELD_GRID_SCALE))},${String(
      Math.round(y * WELD_GRID_SCALE),
    )},${String(Math.round(z * WELD_GRID_SCALE))}`;
    let mapped = vertexByKey.get(key);
    if (mapped === undefined) {
      mapped = outPos.length / 3;
      vertexByKey.set(key, mapped);
      outPos.push(x, y, z);
    }
    remap[i] = mapped;
  }

  const outIdx: number[] = [];
  for (let t = 0; t + 2 < srcIdx.length; t += 3) {
    const rawA = srcIdx[t] ?? 0;
    const rawB = srcIdx[t + 1] ?? 0;
    const rawC = srcIdx[t + 2] ?? 0;
    const a = remap[rawA] ?? 0;
    const b = remap[rawB] ?? 0;
    const c = remap[rawC] ?? 0;
    if (a === b || b === c || c === a) continue;
    outIdx.push(a, b, c);
  }

  return {
    positionsMm: new Float32Array(outPos),
    indices: new Uint32Array(outIdx),
    triangleCount: outIdx.length / 3,
  };
}
