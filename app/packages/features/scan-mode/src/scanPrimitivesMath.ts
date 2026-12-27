import type { ScanTransform, Vec2Mm, Vec3 } from '@3da/core';
import { Vector3 } from 'three';
import { transformPositionsByScan } from './scanAlignmentMath';
import { solveLinearSystem } from './scanRegistrationMath';
import type { ScanPointCloudData } from './scanTypes';

export type SampledSurfacePoint = {
  readonly point: Vec3;
  readonly normal?: Vec3 | undefined;
};

/** Deterministic mulberry32 PRNG for reproducible RANSAC fitting. */
export function makeSeededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Builds an orthonormal (xAxis, yAxis) basis perpendicular to a unit normal. */
export function makeBasisFromNormal(normal: Vec3): {
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  readonly yAxis: Vec3;
} {
  const n = new Vector3(normal.x, normal.y, normal.z).normalize();
  const ref = Math.abs(n.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const x = ref.sub(n.clone().multiplyScalar(ref.dot(n))).normalize();
  const y = new Vector3().crossVectors(n, x).normalize();
  return {
    normal: { x: n.x, y: n.y, z: n.z },
    xAxis: { x: x.x, y: x.y, z: x.z },
    yAxis: { x: y.x, y: y.y, z: y.z },
  };
}

/** Samples world-space points (with optional normals) from a scan or triangle selection set. */
export function sampleCloudPointsForFit(
  cloud: ScanPointCloudData,
  transform: ScanTransform | undefined,
  triangleFilter?: ReadonlySet<number>,
  maxSamples = 800,
): readonly SampledSurfacePoint[] {
  const out: SampledSurfacePoint[] = [];
  if (cloud.mesh && cloud.mesh.indices.length >= 3 && triangleFilter && triangleFilter.size > 0) {
    const pos = transformPositionsByScan(cloud.mesh.positions, transform);
    const idx = cloud.mesh.indices;
    const tris = Array.from(triangleFilter);
    const step = Math.max(1, Math.floor(tris.length / maxSamples));
    for (let i = 0; i < tris.length; i += step) {
      const t = (tris[i] ?? 0) * 3;
      const ia = (idx[t] ?? 0) * 3;
      const ib = (idx[t + 1] ?? 0) * 3;
      const ic = (idx[t + 2] ?? 0) * 3;
      const a = new Vector3(pos[ia] ?? 0, pos[ia + 1] ?? 0, pos[ia + 2] ?? 0);
      const b = new Vector3(pos[ib] ?? 0, pos[ib + 1] ?? 0, pos[ib + 2] ?? 0);
      const c = new Vector3(pos[ic] ?? 0, pos[ic + 1] ?? 0, pos[ic + 2] ?? 0);
      const center = new Vector3().add(a).add(b).add(c).divideScalar(3);
      const n = new Vector3().crossVectors(b.sub(a), c.sub(a));
      const normal = n.lengthSq() > 1e-12 ? n.normalize() : undefined;
      out.push({
        point: { x: center.x, y: center.y, z: center.z },
        normal: normal ? { x: normal.x, y: normal.y, z: normal.z } : undefined,
      });
    }
    return out;
  }
  const srcPos = cloud.mesh ? cloud.mesh.positions : cloud.positions;
  const worldPos = transformPositionsByScan(srcPos, transform);
  const count = Math.floor(worldPos.length / 3);
  const step = Math.max(1, Math.floor(count / maxSamples));
  for (let i = 0; i < count; i += step) {
    const o = i * 3;
    out.push({
      point: { x: worldPos[o] ?? 0, y: worldPos[o + 1] ?? 0, z: worldPos[o + 2] ?? 0 },
    });
  }
  return out;
}

function refineCircleGaussNewton(
  points: readonly Vec2Mm[],
  initCx: number,
  initCy: number,
  initR: number,
): { readonly cx: number; readonly cy: number; readonly r: number } {
  let cx = initCx;
  let cy = initCy;
  let r = initR;
  for (let iter = 0; iter < 8; iter += 1) {
    const jtj = [
      [1e-6, 0, 0],
      [0, 1e-6, 0],
      [0, 0, 1e-6],
    ];
    const jtr = [0, 0, 0];
    for (const p of points) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d < 1e-9) continue;
      const j = [-dx / d, -dy / d, -1];
      const res = d - r;
      for (let a = 0; a < 3; a += 1) {
        jtr[a] = (jtr[a] ?? 0) - (j[a] ?? 0) * res;
        const row = jtj[a];
        if (!row) continue;
        for (let b = 0; b < 3; b += 1) {
          row[b] = (row[b] ?? 0) + (j[a] ?? 0) * (j[b] ?? 0);
        }
      }
    }
    const step = solveLinearSystem(jtj, jtr);
    if (!step) break;
    cx += step[0] ?? 0;
    cy += step[1] ?? 0;
    r = Math.max(1e-6, r + (step[2] ?? 0));
    if (Math.hypot(step[0] ?? 0, step[1] ?? 0, step[2] ?? 0) < 1e-5) break;
  }
  return { cx, cy, r };
}

/** Algebraic Kasa/least-squares 2D circle fit followed by Gauss-Newton radial refinement. */
export function fitCircle2D(points: readonly Vec2Mm[]): {
  readonly center: Vec2Mm;
  readonly radiusMm: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
} | null {
  if (points.length < 3) return null;
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= points.length;
  my /= points.length;
  const ata = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const atb = [0, 0, 0];
  for (const p of points) {
    const u = p.x - mx;
    const v = p.y - my;
    const rhs = u * u + v * v;
    const row = [2 * u, 2 * v, 1];
    for (let r = 0; r < 3; r += 1) {
      atb[r] = (atb[r] ?? 0) + (row[r] ?? 0) * rhs;
      const ar = ata[r];
      if (!ar) continue;
      for (let c = 0; c < 3; c += 1) {
        ar[c] = (ar[c] ?? 0) + (row[r] ?? 0) * (row[c] ?? 0);
      }
    }
  }
  const sol = solveLinearSystem(ata, atb);
  if (!sol) return null;
  const initR = Math.sqrt(Math.max(1e-12, (sol[0] ?? 0) ** 2 + (sol[1] ?? 0) ** 2 + (sol[2] ?? 0)));
  const refined = refineCircleGaussNewton(points, mx + (sol[0] ?? 0), my + (sol[1] ?? 0), initR);
  let sumSq = 0;
  let maxErr = 0;
  for (const p of points) {
    const err = Math.abs(Math.hypot(p.x - refined.cx, p.y - refined.cy) - refined.r);
    sumSq += err * err;
    if (err > maxErr) maxErr = err;
  }
  return {
    center: { x: refined.cx, y: refined.cy },
    radiusMm: refined.r,
    rmsErrorMm: Math.sqrt(sumSq / points.length),
    maxErrorMm: maxErr,
  };
}
