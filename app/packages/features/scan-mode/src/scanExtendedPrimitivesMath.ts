import type { Vec3 } from '@3da/core';
import { Vector3 } from 'three';
import { buildCovarianceFromPoints, symmetricEigen3x3, toV3 } from './scanAlignmentMath';
import { solveLinearSystem } from './scanRegistrationMath';

/** Solves exact circumsphere through 4 non-coplanar points. */
export function circumsphere4Points(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
): { readonly center: Vec3; readonly radiusMm: number } | null {
  const pts = [p1, p2, p3];
  const a: number[][] = [];
  const b: number[] = [];
  const p0Sq = p0.x * p0.x + p0.y * p0.y + p0.z * p0.z;
  for (const p of pts) {
    a.push([2 * (p.x - p0.x), 2 * (p.y - p0.y), 2 * (p.z - p0.z)]);
    b.push(p.x * p.x + p.y * p.y + p.z * p.z - p0Sq);
  }
  const sol = solveLinearSystem(a, b);
  if (!sol) return null;
  const cx = sol[0] ?? 0;
  const cy = sol[1] ?? 0;
  const cz = sol[2] ?? 0;
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) return null;
  const r = Math.hypot(p0.x - cx, p0.y - cy, p0.z - cz);
  if (!Number.isFinite(r) || r < 0.05 || r > 1e5) return null;
  return { center: { x: cx, y: cy, z: cz }, radiusMm: r };
}

/** Computes normal-equation damped Gauss-Newton step for a small parameter vector. */
export function solveDampedGaussNewton(
  paramCount: number,
  residualsAndJac: () => {
    readonly jtj: number[][];
    readonly jtr: number[];
  },
  lambda = 1e-4,
): number[] | null {
  const { jtj, jtr } = residualsAndJac();
  for (let i = 0; i < paramCount; i += 1) {
    const row = jtj[i];
    if (row) row[i] = (row[i] ?? 0) + lambda;
  }
  return solveLinearSystem(jtj, jtr);
}

/** Estimates point cloud axis seed via PCA major eigenvector (for cones) or minor eigenvector (for tori). */
export function pcaAxisSeed(
  points: readonly Vec3[],
  pick: 'major' | 'minor',
): { readonly centroid: Vector3; readonly axis: Vector3 } {
  const { centroid, cov } = buildCovarianceFromPoints(points);
  const eig = symmetricEigen3x3(cov);
  const axis = (pick === 'major' ? eig.vectors[0] : eig.vectors[2]).clone().normalize();
  return { centroid, axis };
}

/** Estimates radial slope and intercept rho(t) = slope * t + intercept along an axis. */
export function linearFitConeProfile(
  points: readonly Vec3[],
  centroid: Vector3,
  axis: Vector3,
): {
  readonly slope: number;
  readonly intercept: number;
  readonly minT: number;
  readonly maxT: number;
  readonly rmsErrorMm: number;
} | null {
  if (points.length < 4) return null;
  let sumT = 0;
  let sumR = 0;
  let sumTT = 0;
  let sumTR = 0;
  let minT = Number.POSITIVE_INFINITY;
  let maxT = Number.NEGATIVE_INFINITY;
  const ts: number[] = [];
  const rs: number[] = [];
  for (const p of points) {
    const d = toV3(p).sub(centroid);
    const t = d.dot(axis);
    const r = Math.hypot(d.x - t * axis.x, d.y - t * axis.y, d.z - t * axis.z);
    ts.push(t);
    rs.push(r);
    sumT += t;
    sumR += r;
    sumTT += t * t;
    sumTR += t * r;
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
  }
  const n = points.length;
  const denom = n * sumTT - sumT * sumT;
  if (Math.abs(denom) < 1e-8) return null;
  const slope = (n * sumTR - sumT * sumR) / denom;
  const intercept = (sumR - slope * sumT) / n;
  let sumSq = 0;
  const cosAlpha = 1 / Math.sqrt(1 + slope * slope);
  for (let i = 0; i < n; i += 1) {
    const pred = slope * (ts[i] ?? 0) + intercept;
    const err = Math.abs((rs[i] ?? 0) - pred) * cosAlpha;
    sumSq += err * err;
  }
  return {
    slope,
    intercept,
    minT,
    maxT,
    rmsErrorMm: Math.sqrt(sumSq / n),
  };
}

/** Signed distance of a point to a torus tube surface given center, unit axis, majorR, minorR. */
export function pointToTorusDist(
  p: Vec3,
  center: Vector3,
  axis: Vector3,
  majorR: number,
  minorR: number,
): number {
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  const dz = p.z - center.z;
  const z = dx * axis.x + dy * axis.y + dz * axis.z;
  const rx = dx - z * axis.x;
  const ry = dy - z * axis.y;
  const rz = dz - z * axis.z;
  const rho = Math.hypot(rx, ry, rz);
  return Math.hypot(rho - majorR, z) - minorR;
}

/** Orthogonal unsigned distance of a point to a right circular cone. */
export function pointToConeDist(
  p: Vec3,
  apex: Vector3,
  axis: Vector3,
  halfAngleRad: number,
): number {
  const d = new Vector3(p.x - apex.x, p.y - apex.y, p.z - apex.z);
  const t = d.dot(axis);
  const rho = Math.hypot(d.x - t * axis.x, d.y - t * axis.y, d.z - t * axis.z);
  return Math.abs(rho * Math.cos(halfAngleRad) - t * Math.sin(halfAngleRad));
}

export function buildAxisPerpBasis(axis: Vector3): { readonly u: Vector3; readonly v: Vector3 } {
  const ref = Math.abs(axis.x) < 0.85 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const u = ref.sub(axis.clone().multiplyScalar(ref.dot(axis))).normalize();
  const v = new Vector3().crossVectors(axis, u).normalize();
  return { u, v };
}
