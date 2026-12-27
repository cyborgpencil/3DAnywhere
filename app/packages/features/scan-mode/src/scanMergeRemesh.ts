import { buildPointCloudData, computeScanBounds } from './scanParsers';
import { reconstructSurface } from './scanReconstruct';
import { computeMeshVertexNormals } from './scanStlParser';
import type { ScanMergeLayerInput, ScanMergePreset, ScanMergeResult } from './scanMeshOpsTypes';
import type { ScanMeshData } from './scanTypes';

const PRESET_DEPTH: Readonly<Record<ScanMergePreset, number>> = {
  coarse: 6,
  medium: 7,
  fine: 8,
};

export function defaultVoxelSizeForPreset(boundsSpanMm: number, preset: ScanMergePreset): number {
  const div = preset === 'coarse' ? 16 : preset === 'medium' ? 32 : 48;
  return Math.max(0.2, Math.round((Math.max(4, boundsSpanMm) / div) * 100) / 100);
}

/**
 * F1.7 Simple concatenation: combines aligned scan meshes into one object while explicitly
 * preserving overlapping surfaces (no automatic welding or volumetric fusion).
 */
export function concatAlignedScans(layers: readonly ScanMergeLayerInput[]): ScanMergeResult {
  if (layers.length === 0) throw new Error('Select at least one scan layer to merge.');
  let totalVerts = 0;
  let totalIdx = 0;
  for (const layer of layers) {
    totalVerts += Math.floor(layer.mesh.positions.length / 3);
    totalIdx += layer.mesh.indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  for (const layer of layers) {
    positions.set(layer.mesh.positions, vOff * 3);
    for (let i = 0; i < layer.mesh.indices.length; i += 1) {
      indices[iOff + i] = (layer.mesh.indices[i] ?? 0) + vOff;
    }
    vOff += Math.floor(layer.mesh.positions.length / 3);
    iOff += layer.mesh.indices.length;
  }
  const normals = computeMeshVertexNormals(positions, indices);
  const mesh: ScanMeshData = { positions, indices, normals };
  return {
    cloud: buildPointCloudData(positions, normals, undefined, mesh),
    mode: 'concat',
    inputLayerCount: layers.length,
    triangleCount: Math.floor(indices.length / 3),
  };
}

function sampleLayerPoints(layers: readonly ScanMergeLayerInput[]): {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
} {
  const posList: number[] = [];
  const normList: number[] = [];
  for (const layer of layers) {
    const p = layer.positions ?? layer.mesh.positions;
    const n =
      layer.normals ??
      layer.mesh.normals ??
      computeMeshVertexNormals(layer.mesh.positions, layer.mesh.indices);
    const vCount = Math.floor(p.length / 3);
    for (let i = 0; i < vCount; i += 1) {
      posList.push(p[i * 3] ?? 0, p[i * 3 + 1] ?? 0, p[i * 3 + 2] ?? 0);
      normList.push(n[i * 3] ?? 0, n[i * 3 + 1] ?? 0, n[i * 3 + 2] ?? 1);
    }
    // Add triangle centroids so coarse flat regions fuse continuously.
    const mp = layer.mesh.positions;
    const mi = layer.mesh.indices;
    const triCount = Math.floor(mi.length / 3);
    for (let t = 0; t < triCount; t += 1) {
      const a = (mi[t * 3] ?? 0) * 3;
      const b = (mi[t * 3 + 1] ?? 0) * 3;
      const c = (mi[t * 3 + 2] ?? 0) * 3;
      const ax = mp[a] ?? 0;
      const ay = mp[a + 1] ?? 0;
      const az = mp[a + 2] ?? 0;
      const bx = mp[b] ?? 0;
      const by = mp[b + 1] ?? 0;
      const bz = mp[b + 2] ?? 0;
      const cx = mp[c] ?? 0;
      const cy = mp[c + 1] ?? 0;
      const cz = mp[c + 2] ?? 0;
      posList.push((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
      const abx = bx - ax;
      const aby = by - ay;
      const abz = bz - az;
      const acx = cx - ax;
      const acy = cy - ay;
      const acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz) || 1;
      normList.push(nx / len, ny / len, nz / len);
    }
  }
  return { positions: new Float32Array(posList), normals: new Float32Array(normList) };
}

/**
 * F1.7 Volumetric merge & remesh: fuses aligned overlapping scan layers through the shared
 * Voxel SDF + Surface Nets reconstructor into one uniform mesh. Originals stay intact.
 */
export function voxelRemeshScans(
  layers: readonly ScanMergeLayerInput[],
  options: {
    readonly preset: ScanMergePreset;
    readonly voxelMm?: number | undefined;
    readonly onProgress?: ((pct: number) => void) | undefined;
    readonly checkCancelled?: (() => void) | undefined;
  },
): ScanMergeResult {
  if (layers.length === 0) throw new Error('Select at least one scan layer to merge.');
  const sampled = sampleLayerPoints(layers);
  const bounds = computeScanBounds(sampled.positions);
  const span = Math.max(
    1,
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
    bounds.maxZ - bounds.minZ,
  );
  let depth = PRESET_DEPTH[options.preset];
  const requestedVoxel = options.voxelMm;
  if (requestedVoxel && requestedVoxel > 0) {
    const dim = Math.max(16, Math.min(64, Math.round(span / requestedVoxel)));
    depth = Math.max(5, Math.min(8, Math.round(Math.log2(dim)) + 2));
  }
  const cloud = reconstructSurface(
    sampled.positions,
    sampled.normals,
    undefined,
    bounds,
    { method: 'sdf', depth, targetFaces: 0 },
    options.onProgress,
    options.checkCancelled,
  );
  const triCount = cloud.mesh ? Math.floor(cloud.mesh.indices.length / 3) : 0;
  return {
    cloud,
    mode: 'remesh',
    inputLayerCount: layers.length,
    triangleCount: triCount,
    voxelMm: requestedVoxel ?? defaultVoxelSizeForPreset(span, options.preset),
  };
}
