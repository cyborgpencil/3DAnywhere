import type { CamStockBox, CamTool } from '@3da/core';
import { buildBvhDropCutter, queryBvhDropCutterZ, type FlatBvhDropCutter } from './bvhDropCutter';
import type { IndexedMeshData } from './camDefaults';
import { buildDropTriangles } from './dropCutter';

const MAX_ENVELOPE_ENTRIES = 8;
const bvhCache = new Map<string, FlatBvhDropCutter>();
const envelopeCache = new Map<string, Float32Array>();

function fnv1aFloat(hash: number, v: number): number {
  const scaled = Math.round(v * 1000) | 0;
  return Math.imul(hash ^ (scaled & 0xffff), 16777619) >>> 0;
}

function fingerprintMeshes(meshes: readonly IndexedMeshData[]): string {
  let h = 2166136261 >>> 0;
  h = Math.imul(h ^ meshes.length, 16777619) >>> 0;
  for (const m of meshes) {
    h = Math.imul(h ^ m.positions.length, 16777619) >>> 0;
    h = Math.imul(h ^ m.indices.length, 16777619) >>> 0;
    const pStride = Math.max(1, Math.floor(m.positions.length / 24));
    for (let i = 0; i < m.positions.length; i += pStride) {
      h = fnv1aFloat(h, m.positions[i] ?? 0);
    }
    const iStride = Math.max(1, Math.floor(m.indices.length / 16));
    for (let i = 0; i < m.indices.length; i += iStride) {
      h = Math.imul(h ^ (m.indices[i] ?? 0), 16777619) >>> 0;
    }
  }
  return h.toString(36);
}

function buildEnvelopeKey(
  meshes: readonly IndexedMeshData[],
  stock: CamStockBox,
  tool: CamTool,
  nx: number,
  ny: number,
): string {
  const bounds = [
    stock.min.x.toFixed(2),
    stock.min.y.toFixed(2),
    stock.min.z.toFixed(2),
    stock.max.x.toFixed(2),
    stock.max.y.toFixed(2),
    stock.max.z.toFixed(2),
  ].join(',');
  const geom = [
    tool.kind,
    tool.diameterMm.toFixed(3),
    (tool.tipDiameterMm ?? 0).toFixed(3),
    (tool.tipAngleDeg ?? 0).toFixed(1),
    (tool.cornerRadiusMm ?? 0).toFixed(3),
  ].join(':');
  return `${fingerprintMeshes(meshes)}|${bounds}|${String(nx)}x${String(ny)}|${geom}`;
}

/** Returns a cached flat drop-cutter BVH for `meshes` (bounded LRU). */
export function getCachedDropBvh(meshes: readonly IndexedMeshData[]): FlatBvhDropCutter | null {
  if (meshes.length === 0) return null;
  const key = fingerprintMeshes(meshes);
  const cached = bvhCache.get(key);
  if (cached) {
    bvhCache.delete(key);
    bvhCache.set(key, cached);
    return cached;
  }
  const bvh = buildBvhDropCutter(buildDropTriangles(meshes));
  bvhCache.set(key, bvh);
  if (bvhCache.size > MAX_ENVELOPE_ENTRIES) {
    const oldest = bvhCache.keys().next().value;
    if (oldest !== undefined) bvhCache.delete(oldest);
  }
  return bvh;
}

/** Computes `computePartEnvelope` with a bounded LRU cache across playback ticks and M6 tools. */
export function getCachedPartEnvelope(
  meshes: readonly IndexedMeshData[],
  stock: CamStockBox,
  tool: CamTool,
  nx: number,
  ny: number,
  dx: number,
  dy: number,
): Float32Array {
  if (meshes.length === 0) return new Float32Array(nx * ny).fill(stock.min.z);
  const key = buildEnvelopeKey(meshes, stock, tool, nx, ny);
  const cached = envelopeCache.get(key);
  if (cached) {
    envelopeCache.delete(key);
    envelopeCache.set(key, cached);
    return cached;
  }
  const env = new Float32Array(nx * ny).fill(stock.min.z);
  const bvh = getCachedDropBvh(meshes);
  if (bvh) {
    for (let iy = 0; iy < ny; iy += 1) {
      const y = stock.min.y + iy * dy;
      for (let ix = 0; ix < nx; ix += 1) {
        env[iy * nx + ix] = queryBvhDropCutterZ(
          bvh,
          stock.min.x + ix * dx,
          y,
          tool,
          stock.min.z,
          0,
        );
      }
    }
  }
  envelopeCache.set(key, env);
  if (envelopeCache.size > MAX_ENVELOPE_ENTRIES) {
    const oldest = envelopeCache.keys().next().value;
    if (oldest !== undefined) envelopeCache.delete(oldest);
  }
  return env;
}

export function clearPartEnvelopeCache(): void {
  bvhCache.clear();
  envelopeCache.clear();
}
