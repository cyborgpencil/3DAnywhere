import type { ScanBoundsMm } from '@3da/core';
import { decimateMesh } from './scanDecimate';
import { buildPointCloudData, computeScanBounds } from './scanParsers';
import type { ScanMeshData, ScanPointCloudData, ScanReconstructOptions } from './scanTypes';

const MAX_GRID_DIM = 96;

/** Estimates outward-pointing normals when the source scan lacks vertex normals. */
export function estimatePointNormals(
  positions: Float32Array,
  boundsMm: ScanBoundsMm,
): Float32Array {
  const n = Math.floor(positions.length / 3);
  const normals = new Float32Array(n * 3);
  const cx = (boundsMm.minX + boundsMm.maxX) * 0.5;
  const cy = (boundsMm.minY + boundsMm.maxY) * 0.5;
  const cz = (boundsMm.minZ + boundsMm.maxZ) * 0.5;
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const dx = (positions[s] ?? 0) - cx;
    const dy = (positions[s + 1] ?? 0) - cy;
    const dz = (positions[s + 2] ?? 0) - cz;
    const len = Math.hypot(dx, dy, dz) || 1;
    normals[s] = dx / len;
    normals[s + 1] = dy / len;
    normals[s + 2] = dz / len;
  }
  return normals;
}

type SdfGrid = {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly originX: number;
  readonly originY: number;
  readonly originZ: number;
  readonly step: number;
  readonly values: Float32Array;
};

function buildPointBuckets(
  positions: Float32Array,
  originX: number,
  originY: number,
  originZ: number,
  cellSize: number,
): Map<string, number[]> {
  const buckets = new Map<string, number[]>();
  const n = Math.floor(positions.length / 3);
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const ix = Math.floor(((positions[s] ?? 0) - originX) / cellSize);
    const iy = Math.floor(((positions[s + 1] ?? 0) - originY) / cellSize);
    const iz = Math.floor(((positions[s + 2] ?? 0) - originZ) / cellSize);
    const k = `${String(ix)},${String(iy)},${String(iz)}`;
    const list = buckets.get(k);
    if (list) list.push(i);
    else buckets.set(k, [i]);
  }
  return buckets;
}

function sampleSignedDistance(
  qx: number,
  qy: number,
  qz: number,
  positions: Float32Array,
  normals: Float32Array,
  buckets: Map<string, number[]>,
  originX: number,
  originY: number,
  originZ: number,
  cellSize: number,
  maxRadius: number,
): number {
  const bx = Math.floor((qx - originX) / cellSize);
  const by = Math.floor((qy - originY) / cellSize);
  const bz = Math.floor((qz - originZ) / cellSize);
  let bestD2 = maxRadius * maxRadius;
  let bestSigned = maxRadius;
  let found = false;

  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        const list = buckets.get(`${String(bx + dx)},${String(by + dy)},${String(bz + dz)}`);
        if (!list) continue;
        for (const i of list) {
          const s = i * 3;
          const vx = qx - (positions[s] ?? 0);
          const vy = qy - (positions[s + 1] ?? 0);
          const vz = qz - (positions[s + 2] ?? 0);
          const d2 = vx * vx + vy * vy + vz * vz;
          if (d2 < bestD2) {
            bestD2 = d2;
            found = true;
            const dot =
              vx * (normals[s] ?? 0) + vy * (normals[s + 1] ?? 0) + vz * (normals[s + 2] ?? 1);
            const dist = Math.sqrt(d2);
            bestSigned = dot >= 0 ? dist : -dist;
          }
        }
      }
    }
  }
  return found ? bestSigned : maxRadius;
}

function evaluateSdfGrid(
  positions: Float32Array,
  normals: Float32Array,
  bounds: ScanBoundsMm,
  depth: number,
  onProgress?: (pct: number) => void,
  checkCancelled?: () => void,
): SdfGrid {
  const clampedDepth = Math.max(4, Math.min(8, Math.round(depth)));
  const targetDim = Math.min(MAX_GRID_DIM, Math.max(16, 1 << (clampedDepth - 2)));
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
  const maxSpan = Math.max(spanX, spanY, spanZ);
  const pad = maxSpan * 0.14;
  const step = (maxSpan + 2 * pad) / (targetDim - 3);
  const nx = Math.min(MAX_GRID_DIM, Math.max(10, Math.ceil((spanX + 2 * pad) / step) + 2));
  const ny = Math.min(MAX_GRID_DIM, Math.max(10, Math.ceil((spanY + 2 * pad) / step) + 2));
  const nz = Math.min(MAX_GRID_DIM, Math.max(10, Math.ceil((spanZ + 2 * pad) / step) + 2));
  const originX = bounds.minX - pad;
  const originY = bounds.minY - pad;
  const originZ = bounds.minZ - pad;
  const bucketCell = step * 1.5;
  const buckets = buildPointBuckets(positions, originX, originY, originZ, bucketCell);
  const values = new Float32Array(nx * ny * nz);
  const maxRadius = step * 3.5;

  for (let z = 0; z < nz; z += 1) {
    checkCancelled?.();
    const qz = originZ + z * step;
    for (let y = 0; y < ny; y += 1) {
      const qy = originY + y * step;
      const rowBase = (z * ny + y) * nx;
      for (let x = 0; x < nx; x += 1) {
        if (x === 0 || y === 0 || z === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1) {
          values[rowBase + x] = maxRadius;
          continue;
        }
        values[rowBase + x] = sampleSignedDistance(
          originX + x * step,
          qy,
          qz,
          positions,
          normals,
          buckets,
          originX,
          originY,
          originZ,
          bucketCell,
          maxRadius,
        );
      }
    }
    onProgress?.(Math.round(((z + 1) / nz) * 70));
  }
  return { nx, ny, nz, originX, originY, originZ, step, values };
}

const CELL_EDGES: readonly (readonly [number, number])[] = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function collectSurfaceNetVertices(grid: SdfGrid): {
  readonly cellVert: Int32Array;
  readonly vertPos: Float32Array;
} {
  const { nx, ny, nz, originX, originY, originZ, step, values } = grid;
  const idxOf = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const vertPos: number[] = [];
  for (let z = 0; z < nz - 1; z += 1) {
    for (let y = 0; y < ny - 1; y += 1) {
      for (let x = 0; x < nx - 1; x += 1) {
        const c = [
          values[idxOf(x, y, z)] ?? 1,
          values[idxOf(x + 1, y, z)] ?? 1,
          values[idxOf(x, y + 1, z)] ?? 1,
          values[idxOf(x + 1, y + 1, z)] ?? 1,
          values[idxOf(x, y, z + 1)] ?? 1,
          values[idxOf(x + 1, y, z + 1)] ?? 1,
          values[idxOf(x, y + 1, z + 1)] ?? 1,
          values[idxOf(x + 1, y + 1, z + 1)] ?? 1,
        ];
        let mask = 0;
        for (let b = 0; b < 8; b += 1) {
          if ((c[b] ?? 1) < 0) mask |= 1 << b;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let hits = 0;
        for (const [e0, e1] of CELL_EDGES) {
          const v0 = c[e0] ?? 1;
          const v1 = c[e1] ?? 1;
          if (v0 < 0 === v1 < 0) continue;
          const t = Math.max(0, Math.min(1, v0 / (v0 - v1 || 1)));
          sx += (e0 & 1) + ((e1 & 1) - (e0 & 1)) * t;
          sy += ((e0 >> 1) & 1) + (((e1 >> 1) & 1) - ((e0 >> 1) & 1)) * t;
          sz += ((e0 >> 2) & 1) + (((e1 >> 2) & 1) - ((e0 >> 2) & 1)) * t;
          hits += 1;
        }
        if (hits === 0) continue;
        cellVert[idxOf(x, y, z)] = vertPos.length / 3;
        vertPos.push(
          originX + (x + sx / hits) * step,
          originY + (y + sy / hits) * step,
          originZ + (z + sz / hits) * step,
        );
      }
    }
  }
  return { cellVert, vertPos: new Float32Array(vertPos) };
}

function extractSurfaceNets(grid: SdfGrid): ScanMeshData {
  const { nx, ny, nz, values } = grid;
  const idxOf = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const { cellVert, vertPos } = collectSurfaceNetVertices(grid);
  const indices: number[] = [];
  const pushQuad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, c, b, a, d, c);
    else indices.push(a, b, c, a, c, d);
  };
  for (let z = 1; z < nz - 1; z += 1) {
    for (let y = 1; y < ny - 1; y += 1) {
      for (let x = 1; x < nx - 1; x += 1) {
        const v0 = (values[idxOf(x, y, z)] ?? 1) < 0;
        if (x < nx - 1 && v0 !== (values[idxOf(x + 1, y, z)] ?? 1) < 0) {
          pushQuad(
            cellVert[idxOf(x, y - 1, z - 1)] ?? -1,
            cellVert[idxOf(x, y, z - 1)] ?? -1,
            cellVert[idxOf(x, y, z)] ?? -1,
            cellVert[idxOf(x, y - 1, z)] ?? -1,
            v0,
          );
        }
        if (y < ny - 1 && v0 !== (values[idxOf(x, y + 1, z)] ?? 1) < 0) {
          pushQuad(
            cellVert[idxOf(x - 1, y, z - 1)] ?? -1,
            cellVert[idxOf(x - 1, y, z)] ?? -1,
            cellVert[idxOf(x, y, z)] ?? -1,
            cellVert[idxOf(x, y, z - 1)] ?? -1,
            v0,
          );
        }
        if (z < nz - 1 && v0 !== (values[idxOf(x, y, z + 1)] ?? 1) < 0) {
          pushQuad(
            cellVert[idxOf(x - 1, y - 1, z)] ?? -1,
            cellVert[idxOf(x, y - 1, z)] ?? -1,
            cellVert[idxOf(x, y, z)] ?? -1,
            cellVert[idxOf(x - 1, y, z)] ?? -1,
            v0,
          );
        }
      }
    }
  }
  return { positions: vertPos, indices: new Uint32Array(indices) };
}

/** Reconstructs a watertight triangle mesh from a point cloud using Voxel SDF + Surface Nets. */
export function reconstructSurface(
  positions: Float32Array,
  normals: Float32Array | undefined,
  colors: Uint8Array | undefined,
  boundsMm: ScanBoundsMm | undefined,
  options: ScanReconstructOptions,
  onProgress?: (pct: number) => void,
  checkCancelled?: () => void,
): ScanPointCloudData {
  const effectiveBounds = boundsMm ?? computeScanBounds(positions);
  const effectiveNormals = normals ?? estimatePointNormals(positions, effectiveBounds);
  const sdf = evaluateSdfGrid(
    positions,
    effectiveNormals,
    effectiveBounds,
    options.depth,
    onProgress,
    checkCancelled,
  );
  checkCancelled?.();
  onProgress?.(85);
  let mesh = extractSurfaceNets(sdf);
  if (options.targetFaces > 0 && mesh.indices.length / 3 > options.targetFaces) {
    mesh = decimateMesh(mesh, options.targetFaces);
  }
  onProgress?.(100);
  return buildPointCloudData(positions, effectiveNormals, colors, mesh);
}
