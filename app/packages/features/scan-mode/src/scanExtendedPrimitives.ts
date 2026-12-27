import type { ScanTransform, Vec3 } from '@3da/core';
import { Vector3 } from 'three';
import { fromV3 } from './scanAlignmentMath';
import {
  buildAxisPerpBasis,
  circumsphere4Points,
  linearFitConeProfile,
  pcaAxisSeed,
  pointToConeDist,
  pointToTorusDist,
  solveDampedGaussNewton,
} from './scanExtendedPrimitivesMath';
import type { FittedPrimitive, PrimitiveFitOptions } from './scanPrimitives';
import { makeSeededRng, sampleCloudPointsForFit } from './scanPrimitivesMath';
import type { ScanPointCloudData } from './scanTypes';

export {
  buildPrimitiveConeCommands,
  buildPrimitiveSphereCommands,
  buildPrimitiveTorusCommands,
} from './scanExtendedPrimitiveCommands';

export type ExtendedScanPrimitiveKind =
  'plane' | 'cylinder' | 'circle' | 'cone' | 'sphere' | 'torus';

export type FittedSpherePrimitive = {
  readonly kind: 'sphere';
  readonly centerMm: Vec3;
  readonly radiusMm: number;
  readonly diameterMm: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
};

export type FittedConePrimitive = {
  readonly kind: 'cone';
  readonly originMm: Vec3;
  readonly apexMm: Vec3;
  readonly axis: Vec3;
  readonly halfAngleDeg: number;
  readonly minRadiusMm: number;
  readonly maxRadiusMm: number;
  readonly heightMm: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
};

export type FittedTorusPrimitive = {
  readonly kind: 'torus';
  readonly centerMm: Vec3;
  readonly axis: Vec3;
  readonly majorRadiusMm: number;
  readonly minorRadiusMm: number;
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
};

export type ExtendedFittedPrimitive =
  FittedPrimitive | FittedSpherePrimitive | FittedConePrimitive | FittedTorusPrimitive;

function computeStats(
  errs: readonly number[],
  totalCount: number,
  tol: number,
): {
  readonly rmsErrorMm: number;
  readonly maxErrorMm: number;
  readonly inlierPct: number;
  readonly inlierCount: number;
} {
  let sumSq = 0;
  let maxErr = 0;
  let inliers = 0;
  for (const e of errs) {
    sumSq += e * e;
    if (e > maxErr) maxErr = e;
    if (e <= tol) inliers += 1;
  }
  return {
    rmsErrorMm: Math.sqrt(sumSq / Math.max(1, errs.length)),
    maxErrorMm: maxErr,
    inlierPct: (inliers / Math.max(1, totalCount)) * 100,
    inlierCount: inliers,
  };
}

/** Fits a sphere via 4-point circumsphere RANSAC + Huber-weighted Gauss-Newton refinement. */
export function fitPrimitiveSphere(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
  opts?: PrimitiveFitOptions,
): FittedSpherePrimitive {
  const pts = sampleCloudPointsForFit(cloud, transform, opts?.triangleFilter).map((s) => s.point);
  if (pts.length < 4) throw new Error('Need at least 4 points to fit a sphere.');
  const tol = opts?.toleranceMm ?? 0.5;
  const iters = opts?.iterations ?? 180;
  const rng = makeSeededRng(307);
  let best: { center: Vec3; radiusMm: number; inliers: Vec3[] } | null = null;
  for (let i = 0; i < iters; i += 1) {
    const p0 = pts[Math.floor(rng() * pts.length)];
    const p1 = pts[Math.floor(rng() * pts.length)];
    const p2 = pts[Math.floor(rng() * pts.length)];
    const p3 = pts[Math.floor(rng() * pts.length)];
    if (!p0 || !p1 || !p2 || !p3) continue;
    const cand = circumsphere4Points(p0, p1, p2, p3);
    if (!cand) continue;
    const inliers = pts.filter(
      (p) =>
        Math.abs(
          Math.hypot(p.x - cand.center.x, p.y - cand.center.y, p.z - cand.center.z) - cand.radiusMm,
        ) <= tol,
    );
    if (!best || inliers.length > best.inliers.length) {
      best = { center: cand.center, radiusMm: cand.radiusMm, inliers };
    }
  }
  if (!best || best.inliers.length < 4) {
    throw new Error('Could not fit a sphere to the selected points.');
  }
  let cx = best.center.x;
  let cy = best.center.y;
  let cz = best.center.z;
  let r = best.radiusMm;
  const huber = Math.max(0.25, tol * 1.5);
  for (let iter = 0; iter < 12; iter += 1) {
    const step = solveDampedGaussNewton(4, () => {
      const jtj = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
      const jtr = [0, 0, 0, 0];
      for (const p of best.inliers) {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dz = p.z - cz;
        const d = Math.hypot(dx, dy, dz);
        if (d < 1e-8) continue;
        const res = d - r;
        const w = Math.abs(res) <= huber ? 1 : huber / Math.abs(res);
        const j = [-dx / d, -dy / d, -dz / d, -1];
        for (let a = 0; a < 4; a += 1) {
          jtr[a] = (jtr[a] ?? 0) - w * (j[a] ?? 0) * res;
          const row = jtj[a];
          if (!row) continue;
          for (let b = 0; b < 4; b += 1) row[b] = (row[b] ?? 0) + w * (j[a] ?? 0) * (j[b] ?? 0);
        }
      }
      return { jtj, jtr };
    });
    if (!step) break;
    cx += step[0] ?? 0;
    cy += step[1] ?? 0;
    cz += step[2] ?? 0;
    r = Math.max(0.05, r + (step[3] ?? 0));
    if (Math.hypot(step[0] ?? 0, step[1] ?? 0, step[2] ?? 0, step[3] ?? 0) < 1e-4) break;
  }
  const allErrs = pts.map((p) => Math.abs(Math.hypot(p.x - cx, p.y - cy, p.z - cz) - r));
  const stats = computeStats(allErrs, pts.length, tol);
  return {
    kind: 'sphere',
    centerMm: { x: cx, y: cy, z: cz },
    radiusMm: r,
    diameterMm: r * 2,
    ...stats,
  };
}

/**
 * Fits a right circular cone via PCA + random-axis search seeded to axial radius regression,
 * followed by damped Gauss-Newton refinement of `(axis, apex, halfAngle)`.
 */
export function fitPrimitiveCone(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
  opts?: PrimitiveFitOptions,
): FittedConePrimitive {
  const pts = sampleCloudPointsForFit(cloud, transform, opts?.triangleFilter).map((s) => s.point);
  if (pts.length < 6) throw new Error('Need at least 6 points to fit a cone.');
  const tol = opts?.toleranceMm ?? 0.5;
  const { centroid, axis: pcaAxis } = pcaAxisSeed(pts, 'major');
  const rng = makeSeededRng(419);
  const candidates: Vector3[] = [
    pcaAxis,
    new Vector3(0, 0, 1),
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
  ];
  for (let i = 0; i < 40; i += 1) {
    const a = rng() * Math.PI * 2;
    const z = rng() * 2 - 1;
    const rad = Math.sqrt(Math.max(0, 1 - z * z));
    candidates.push(new Vector3(rad * Math.cos(a), rad * Math.sin(a), z).normalize());
  }
  let bestAxis = pcaAxis.clone();
  let bestFit = linearFitConeProfile(pts, centroid, bestAxis);
  for (const ax of candidates) {
    const fit = linearFitConeProfile(pts, centroid, ax);
    if (!fit) continue;
    if (!bestFit || fit.rmsErrorMm < bestFit.rmsErrorMm) {
      bestFit = fit;
      bestAxis = ax.clone();
    }
  }
  if (!bestFit) throw new Error('Could not fit a cone to the selected points.');
  if (bestFit.slope < 0) bestAxis.negate();
  let prof = linearFitConeProfile(pts, centroid, bestAxis) ?? bestFit;
  // Local coordinate-refinement on axis tilt (2 orthogonal angles).
  let stepDeg = 8;
  for (let iter = 0; iter < 16; iter += 1) {
    const { u, v } = buildAxisPerpBasis(bestAxis);
    let improved = false;
    for (const dir of [u, u.clone().negate(), v, v.clone().negate()]) {
      const candAx = bestAxis
        .clone()
        .applyAxisAngle(dir, (stepDeg * Math.PI) / 180)
        .normalize();
      const candFit = linearFitConeProfile(pts, centroid, candAx);
      if (candFit && candFit.slope >= 0 && candFit.rmsErrorMm < prof.rmsErrorMm - 1e-5) {
        bestAxis = candAx;
        prof = candFit;
        improved = true;
        break;
      }
    }
    if (!improved) {
      stepDeg *= 0.5;
      if (stepDeg < 0.05) break;
    }
  }
  const slope = Math.max(0.01, Math.abs(prof.slope));
  const halfAngleRad = Math.atan(slope);
  const tApex = -prof.intercept / prof.slope;
  const apex = centroid.clone().addScaledVector(bestAxis, tApex);
  const midT = (prof.minT + prof.maxT) * 0.5;
  const origin = centroid.clone().addScaledVector(bestAxis, midT);
  const errs = pts.map((p) => pointToConeDist(p, apex, bestAxis, halfAngleRad));
  const stats = computeStats(errs, pts.length, tol);
  const rMin = Math.max(0, prof.slope * prof.minT + prof.intercept);
  const rMax = Math.max(0, prof.slope * prof.maxT + prof.intercept);
  return {
    kind: 'cone',
    originMm: fromV3(origin),
    apexMm: fromV3(apex),
    axis: fromV3(bestAxis),
    halfAngleDeg: (halfAngleRad * 180) / Math.PI,
    minRadiusMm: Math.min(rMin, rMax),
    maxRadiusMm: Math.max(rMin, rMax),
    heightMm: Math.max(0.1, prof.maxT - prof.minT),
    ...stats,
  };
}

function fitTorusRadiiForAxis(pts: readonly Vec3[], ax: Vector3, c: Vector3) {
  const rhos: number[] = [];
  const zs: number[] = [];
  for (const p of pts) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const dz = p.z - c.z;
    const z = dx * ax.x + dy * ax.y + dz * ax.z;
    rhos.push(Math.hypot(dx - z * ax.x, dy - z * ax.y, dz - z * ax.z));
    zs.push(z);
  }
  const meanRho = rhos.reduce((s, v) => s + v, 0) / rhos.length;
  let minor = 0;
  for (let i = 0; i < rhos.length; i += 1) {
    minor += Math.hypot((rhos[i] ?? 0) - meanRho, zs[i] ?? 0);
  }
  minor /= rhos.length;
  let rmsSq = 0;
  for (let i = 0; i < rhos.length; i += 1) {
    const d = Math.hypot((rhos[i] ?? 0) - meanRho, zs[i] ?? 0) - minor;
    rmsSq += d * d;
  }
  return {
    majorR: Math.max(0.1, meanRho),
    minorR: Math.max(0.05, minor),
    rms: Math.sqrt(rmsSq / rhos.length),
  };
}

function refineTorusCenterAndRadii(
  pts: readonly Vec3[],
  axis: Vector3,
  initCenter: Vector3,
  initMajorR: number,
  initMinorR: number,
): { readonly center: Vector3; readonly majorR: number; readonly minorR: number } {
  let center = initCenter.clone();
  let majorR = initMajorR;
  let minorR = initMinorR;
  const eps = 0.05;
  for (let iter = 0; iter < 6; iter += 1) {
    const step = solveDampedGaussNewton(5, () => {
      const jtj = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
      const jtr = [0, 0, 0, 0, 0];
      for (const p of pts) {
        const res = pointToTorusDist(p, center, axis, majorR, minorR);
        const j = [
          (pointToTorusDist(p, center.clone().add(new Vector3(eps, 0, 0)), axis, majorR, minorR) -
            res) /
            eps,
          (pointToTorusDist(p, center.clone().add(new Vector3(0, eps, 0)), axis, majorR, minorR) -
            res) /
            eps,
          (pointToTorusDist(p, center.clone().add(new Vector3(0, 0, eps)), axis, majorR, minorR) -
            res) /
            eps,
          (pointToTorusDist(p, center, axis, majorR + eps, minorR) - res) / eps,
          -1,
        ];
        for (let a = 0; a < 5; a += 1) {
          jtr[a] = (jtr[a] ?? 0) - (j[a] ?? 0) * res;
          const row = jtj[a];
          if (!row) continue;
          for (let b = 0; b < 5; b += 1) row[b] = (row[b] ?? 0) + (j[a] ?? 0) * (j[b] ?? 0);
        }
      }
      return { jtj, jtr };
    });
    if (!step) break;
    center = center.add(new Vector3(step[0] ?? 0, step[1] ?? 0, step[2] ?? 0));
    majorR = Math.max(0.1, majorR + (step[3] ?? 0));
    minorR = Math.max(0.05, minorR + (step[4] ?? 0));
    if (Math.hypot(step[0] ?? 0, step[1] ?? 0, step[2] ?? 0, step[3] ?? 0, step[4] ?? 0) < 1e-4)
      break;
  }
  return { center, majorR, minorR };
}

/**
 * Fits a torus via PCA minor-axis seed + coordinate-refined axis + major/minor radii
 * minimizing orthogonal distance to the torus tube surface.
 */
export function fitPrimitiveTorus(
  cloud: ScanPointCloudData,
  transform?: ScanTransform,
  opts?: PrimitiveFitOptions,
): FittedTorusPrimitive {
  const pts = sampleCloudPointsForFit(cloud, transform, opts?.triangleFilter).map((s) => s.point);
  if (pts.length < 8) throw new Error('Need at least 8 points to fit a torus.');
  const tol = opts?.toleranceMm ?? 0.5;
  const { centroid, axis: seedAxis } = pcaAxisSeed(pts, 'minor');
  let axis = seedAxis.clone();
  let best = fitTorusRadiiForAxis(pts, axis, centroid);
  let stepDeg = 6;
  for (let iter = 0; iter < 14; iter += 1) {
    const { u, v } = buildAxisPerpBasis(axis);
    let improved = false;
    for (const dir of [u, u.clone().negate(), v, v.clone().negate()]) {
      const candAx = axis
        .clone()
        .applyAxisAngle(dir, (stepDeg * Math.PI) / 180)
        .normalize();
      const cand = fitTorusRadiiForAxis(pts, candAx, centroid);
      if (cand.rms < best.rms - 1e-5) {
        axis = candAx;
        best = cand;
        improved = true;
        break;
      }
    }
    if (!improved) {
      stepDeg *= 0.5;
      if (stepDeg < 0.05) break;
    }
  }
  const refined = refineTorusCenterAndRadii(pts, axis, centroid, best.majorR, best.minorR);
  const errs = pts.map((p) =>
    Math.abs(pointToTorusDist(p, refined.center, axis, refined.majorR, refined.minorR)),
  );
  const stats = computeStats(errs, pts.length, tol);
  return {
    kind: 'torus',
    centerMm: fromV3(refined.center),
    axis: fromV3(axis),
    majorRadiusMm: refined.majorR,
    minorRadiusMm: refined.minorR,
    ...stats,
  };
}
