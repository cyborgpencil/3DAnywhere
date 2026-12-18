import type { IndexedMeshData } from './camDefaults';

const X_BINS = 64;

export type RotaryMeshPrep = {
  readonly meshes: readonly IndexedMeshData[];
  readonly minX: number;
  readonly invBinWidth: number;
  readonly bins: readonly (readonly { readonly meshIdx: number; readonly triIdx: number }[])[];
  readonly hasTriangles: boolean;
};

/**
 * Returns outer blank radius at polar angle `thetaRad` (`0` at `+Z`, `PI/2` at `+Y`).
 * When `squareStock` is true, `diameterMm` is the flat-to-flat square width/height.
 */
export function rotaryBlankRadiusAt(
  diameterMm: number,
  thetaRad: number,
  squareStock = false,
): number {
  const half = Math.max(1, diameterMm * 0.5);
  if (!squareStock) return half;
  const denom = Math.max(Math.abs(Math.sin(thetaRad)), Math.abs(Math.cos(thetaRad)));
  return half / Math.max(Math.SQRT1_2, denom);
}

/** Builds an X-binned triangle accelerator for fast rotary radial surface queries. */
export function prepareRotaryMeshSampler(
  meshes: readonly IndexedMeshData[],
  minX: number,
  maxX: number,
  padMm: number,
): RotaryMeshPrep {
  const span = Math.max(1e-3, maxX - minX);
  const invBinWidth = X_BINS / span;
  const bins: Array<Array<{ readonly meshIdx: number; readonly triIdx: number }>> = Array.from(
    { length: X_BINS },
    () => [],
  );
  let hasTriangles = false;
  for (let mIdx = 0; mIdx < meshes.length; mIdx += 1) {
    const mesh = meshes[mIdx];
    if (!mesh) continue;
    const p = mesh.positions;
    const idx = mesh.indices;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i0 = (idx[t] ?? 0) * 3;
      const i1 = (idx[t + 1] ?? 0) * 3;
      const i2 = (idx[t + 2] ?? 0) * 3;
      const triMin = Math.min(p[i0] ?? 0, p[i1] ?? 0, p[i2] ?? 0) - padMm;
      const triMax = Math.max(p[i0] ?? 0, p[i1] ?? 0, p[i2] ?? 0) + padMm;
      if (triMax < minX || triMin > maxX) continue;
      hasTriangles = true;
      const b0 = Math.max(0, Math.min(X_BINS - 1, Math.floor((triMin - minX) * invBinWidth)));
      const b1 = Math.max(0, Math.min(X_BINS - 1, Math.floor((triMax - minX) * invBinWidth)));
      for (let b = b0; b <= b1; b += 1) {
        bins[b]?.push({ meshIdx: mIdx, triIdx: t });
      }
    }
  }
  return { meshes, minX, invBinWidth, bins, hasTriangles };
}

function rayIntersectBin(
  prep: RotaryMeshPrep,
  qx: number,
  sinT: number,
  cosT: number,
): number | null {
  const b = Math.max(0, Math.min(X_BINS - 1, Math.floor((qx - prep.minX) * prep.invBinWidth)));
  const entries = prep.bins[b];
  if (!entries || entries.length === 0) return null;
  let best = -1;
  for (let k = 0; k < entries.length; k += 1) {
    const entry = entries[k];
    if (!entry) continue;
    const mesh = prep.meshes[entry.meshIdx];
    if (!mesh) continue;
    const p = mesh.positions;
    const idx = mesh.indices;
    const i0 = (idx[entry.triIdx] ?? 0) * 3;
    const i1 = (idx[entry.triIdx + 1] ?? 0) * 3;
    const i2 = (idx[entry.triIdx + 2] ?? 0) * 3;
    const x0 = (p[i0] ?? 0) - qx;
    const x1 = (p[i1] ?? 0) - qx;
    const x2 = (p[i2] ?? 0) - qx;
    const y0 = p[i0 + 1] ?? 0;
    const z0 = p[i0 + 2] ?? 0;
    const y1 = p[i1 + 1] ?? 0;
    const z1 = p[i1 + 2] ?? 0;
    const y2 = p[i2 + 1] ?? 0;
    const z2 = p[i2 + 2] ?? 0;
    const w0 = y0 * cosT - z0 * sinT;
    const w1 = y1 * cosT - z1 * sinT;
    const w2 = y2 * cosT - z2 * sinT;
    const det = (x1 - x0) * (w2 - w0) - (x2 - x0) * (w1 - w0);
    if (Math.abs(det) < 1e-9) continue;
    const u = (-x0 * (w2 - w0) + w0 * (x2 - x0)) / det;
    const v = ((x1 - x0) * -w0 + (w1 - w0) * x0) / det;
    if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
    const r0 = y0 * sinT + z0 * cosT;
    const r1 = y1 * sinT + z1 * cosT;
    const r2 = y2 * sinT + z2 * cosT;
    const r = r0 + u * (r1 - r0) + v * (r2 - r0);
    if (r > best) best = r;
  }
  return best >= 0 ? best : null;
}

/**
 * Samples the maximum radial model height `R(x, theta)` under a cutter footprint of radius
 * `toolRadiusMm` so roughing leaves ridges uncut and finishing tracks carved 3D relief closely.
 */
export function sampleRotaryRadiusAt(
  prep: RotaryMeshPrep,
  x: number,
  thetaRad: number,
  toolRadiusMm: number,
  fallbackRadiusMm: number,
): number {
  if (!prep.hasTriangles) return fallbackRadiusMm;
  let best = -1;
  const dx = Math.max(0.1, toolRadiusMm * 0.6);
  const xOffsets = toolRadiusMm > 0.35 ? [0, -dx, dx] : [0];
  const dAng =
    toolRadiusMm > 0.35 ? Math.min(0.22, toolRadiusMm / Math.max(4, fallbackRadiusMm)) : 0;
  const aOffsets = dAng > 0 ? [0, -dAng, dAng] : [0];
  for (const ax of xOffsets) {
    for (const da of aOffsets) {
      const th = thetaRad + da;
      const hit = rayIntersectBin(prep, x + ax, Math.sin(th), Math.cos(th));
      if (hit !== null && hit > best) best = hit;
    }
  }
  return best >= 0 ? best : fallbackRadiusMm;
}
