import type { ScanBoundsMm, ScanCropBoxMm } from '@3da/core';
import { buildPointCloudData } from './scanParsers';
import type { ScanCropResult, ScanOutlierResult, ScanPointCloudData } from './scanTypes';

function filterByMask(
  positions: Float32Array,
  normals: Float32Array | undefined,
  colors: Uint8Array | undefined,
  keepMask: Uint8Array,
): {
  readonly cloud: ScanPointCloudData;
  readonly removedPositions: Float32Array;
  readonly removedCount: number;
} {
  const n = Math.floor(positions.length / 3);
  let kept = 0;
  for (let i = 0; i < n; i += 1) {
    if (keepMask[i] === 1) kept += 1;
  }
  const removedCount = n - kept;
  const kPos = new Float32Array(kept * 3);
  const kNrm = normals ? new Float32Array(kept * 3) : undefined;
  const kCol = colors ? new Uint8Array(kept * 3) : undefined;
  const rPos = new Float32Array(removedCount * 3);
  let ki = 0;
  let ri = 0;
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const x = positions[s] ?? 0;
    const y = positions[s + 1] ?? 0;
    const z = positions[s + 2] ?? 0;
    if (keepMask[i] === 1) {
      const d = ki * 3;
      kPos[d] = x;
      kPos[d + 1] = y;
      kPos[d + 2] = z;
      if (kNrm && normals) {
        kNrm[d] = normals[s] ?? 0;
        kNrm[d + 1] = normals[s + 1] ?? 0;
        kNrm[d + 2] = normals[s + 2] ?? 1;
      }
      if (kCol && colors) {
        kCol[d] = colors[s] ?? 200;
        kCol[d + 1] = colors[s + 1] ?? 200;
        kCol[d + 2] = colors[s + 2] ?? 200;
      }
      ki += 1;
    } else {
      const d = ri * 3;
      rPos[d] = x;
      rPos[d + 1] = y;
      rPos[d + 2] = z;
      ri += 1;
    }
  }
  return {
    cloud: buildPointCloudData(kPos, kNrm, kCol),
    removedPositions: rPos,
    removedCount,
  };
}

/** Crops a point cloud to an axis-aligned bounding box in mm. */
export function cropPointCloud(
  positions: Float32Array,
  normals: Float32Array | undefined,
  colors: Uint8Array | undefined,
  cropBoxMm: ScanCropBoxMm,
): ScanCropResult {
  const n = Math.floor(positions.length / 3);
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const x = positions[s] ?? 0;
    const y = positions[s + 1] ?? 0;
    const z = positions[s + 2] ?? 0;
    if (
      x >= cropBoxMm.minX &&
      x <= cropBoxMm.maxX &&
      y >= cropBoxMm.minY &&
      y <= cropBoxMm.maxY &&
      z >= cropBoxMm.minZ &&
      z <= cropBoxMm.maxZ
    ) {
      keep[i] = 1;
    }
  }
  const out = filterByMask(positions, normals, colors, keep);
  if (out.cloud.pointCount === 0) {
    throw new Error('Crop box kept zero points.');
  }
  return {
    cloud: out.cloud,
    trimmedPositions: out.removedPositions,
    trimmedCount: out.removedCount,
  };
}

function computeNearestNeighborDistances(
  positions: Float32Array,
  boundsMm: ScanBoundsMm,
  cell: number,
  fallbackSpan: number,
): Float64Array {
  const n = Math.floor(positions.length / 3);
  const buckets = new Map<string, number[]>();
  const keyOf = (ix: number, iy: number, iz: number) => `${String(ix)},${String(iy)},${String(iz)}`;
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const k = keyOf(
      Math.floor(((positions[s] ?? 0) - boundsMm.minX) / cell),
      Math.floor(((positions[s + 1] ?? 0) - boundsMm.minY) / cell),
      Math.floor(((positions[s + 2] ?? 0) - boundsMm.minZ) / cell),
    );
    const arr = buckets.get(k);
    if (arr) arr.push(i);
    else buckets.set(k, [i]);
  }
  const scores = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const s = i * 3;
    const px = positions[s] ?? 0;
    const py = positions[s + 1] ?? 0;
    const pz = positions[s + 2] ?? 0;
    const ix = Math.floor((px - boundsMm.minX) / cell);
    const iy = Math.floor((py - boundsMm.minY) / cell);
    const iz = Math.floor((pz - boundsMm.minZ) / cell);
    let minD2 = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const list = buckets.get(keyOf(ix + dx, iy + dy, iz + dz));
          if (!list) continue;
          for (const j of list) {
            if (j === i) continue;
            const js = j * 3;
            const d2 =
              (px - (positions[js] ?? 0)) ** 2 +
              (py - (positions[js + 1] ?? 0)) ** 2 +
              (pz - (positions[js + 2] ?? 0)) ** 2;
            if (d2 < minD2) minD2 = d2;
          }
        }
      }
    }
    scores[i] = Number.isFinite(minD2) ? Math.sqrt(minD2) : fallbackSpan;
  }
  return scores;
}

/** Statistical outlier removal dropping points whose nearest-neighbor distance exceeds `mean + sigma * stdDev`. */
export function removeOutliers(
  positions: Float32Array,
  normals: Float32Array | undefined,
  colors: Uint8Array | undefined,
  boundsMm: ScanBoundsMm,
  sigma: number,
): ScanOutlierResult {
  const n = Math.floor(positions.length / 3);
  if (n <= 8) {
    return {
      cloud: buildPointCloudData(positions, normals, colors),
      removedPositions: new Float32Array(0),
      removedCount: 0,
    };
  }
  const span = Math.max(
    1,
    boundsMm.maxX - boundsMm.minX,
    boundsMm.maxY - boundsMm.minY,
    boundsMm.maxZ - boundsMm.minZ,
  );
  const cell = Math.max(span / 18, 0.5);
  const scores = computeNearestNeighborDistances(positions, boundsMm, cell, span);
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += scores[i] ?? 0;
  const mean = sum / n;
  let variance = 0;
  for (let i = 0; i < n; i += 1) {
    const d = (scores[i] ?? mean) - mean;
    variance += d * d;
  }
  const stdDev = Math.sqrt(variance / n);
  const threshold = mean + Math.max(0.5, sigma) * Math.max(stdDev, span * 0.01);
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) {
    if ((scores[i] ?? 0) <= threshold) keep[i] = 1;
  }
  const out = filterByMask(positions, normals, colors, keep);
  return {
    cloud: out.cloud,
    removedPositions: out.removedPositions,
    removedCount: out.removedCount,
  };
}
