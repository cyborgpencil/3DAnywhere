import type { Vec2Mm } from '@3da/core';
import { roundCoordMm } from '@3da/sketch';

export type CanonicalOutlineCircle = {
  readonly center: Vec2Mm;
  readonly diameterMm: number;
};

const MIN_CIRCLE_SEGMENTS = 16;
const MIN_CIRCLE_RADIUS_MM = 0.25;
const MAX_ANGULAR_GAP_RAD = Math.PI / 4;
const WINDING_TOL_RAD = 0.1;

function solveKasaCircleFit(pts: readonly Vec2Mm[]): {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
} | null {
  const n = pts.length;
  let meanX = 0;
  let meanY = 0;
  for (const pt of pts) {
    meanX += pt.x;
    meanY += pt.y;
  }
  meanX /= n;
  meanY /= n;

  // Solve centered Kasa normal equations: 2*du*a + 2*dv*b + c = du^2 + dv^2
  let suu = 0;
  let suv = 0;
  let svv = 0;
  let suuu = 0;
  let suvv = 0;
  let svvv = 0;
  let svuu = 0;
  for (const pt of pts) {
    const u = pt.x - meanX;
    const v = pt.y - meanY;
    const u2 = u * u;
    const v2 = v * v;
    suu += u2;
    suv += u * v;
    svv += v2;
    suuu += u2 * u;
    suvv += u * v2;
    svvv += v2 * v;
    svuu += v * u2;
  }

  const det = suu * svv - suv * suv;
  if (Math.abs(det) <= 1e-10) return null;

  const rhsU = 0.5 * (suuu + suvv);
  const rhsV = 0.5 * (svvv + svuu);
  const uc = (rhsU * svv - rhsV * suv) / det;
  const vc = (suu * rhsV - suv * rhsU) / det;
  const radiusSq = uc * uc + vc * vc + (suu + svv) / n;
  if (!Number.isFinite(radiusSq) || radiusSq <= 0) return null;
  const radius = Math.sqrt(radiusSq);
  if (radius < MIN_CIRCLE_RADIUS_MM) return null;

  return { cx: meanX + uc, cy: meanY + vc, radius };
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function hasFullCircleCoverage(pts: readonly Vec2Mm[], cx: number, cy: number): boolean {
  const angles = pts.map((p) => Math.atan2(p.y - cy, p.x - cx));
  let totalTurn = 0;
  for (let i = 0; i < angles.length; i += 1) {
    const a = angles[i] ?? 0;
    const b = angles[(i + 1) % angles.length] ?? 0;
    totalTurn += normalizeAngleDelta(b - a);
  }
  if (Math.abs(Math.abs(totalTurn) - Math.PI * 2) > WINDING_TOL_RAD) {
    return false;
  }

  const sorted = [...angles].sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = (sorted[i] ?? 0) - (sorted[i - 1] ?? 0);
    if (gap > maxGap) maxGap = gap;
  }
  const wrapGap = (sorted[0] ?? 0) + Math.PI * 2 - (sorted[sorted.length - 1] ?? 0);
  return Math.max(maxGap, wrapGap) <= MAX_ANGULAR_GAP_RAD;
}

/**
 * Detects whether a closed 2D polygon chain is a tessellated full circle (e.g. cylinder cap
 * or circular hole boundary) and returns its canonical center & diameter, else `null`.
 */
export function detectFullCircleLoop2D(pts: readonly Vec2Mm[]): CanonicalOutlineCircle | null {
  if (pts.length < MIN_CIRCLE_SEGMENTS) return null;
  const fit = solveKasaCircleFit(pts);
  if (!fit) return null;

  const radialTol = Math.max(0.05, fit.radius * 0.005);
  for (const pt of pts) {
    const err = Math.abs(Math.hypot(pt.x - fit.cx, pt.y - fit.cy) - fit.radius);
    if (err > radialTol) return null;
  }

  if (!hasFullCircleCoverage(pts, fit.cx, fit.cy)) return null;

  return {
    center: { x: roundCoordMm(fit.cx), y: roundCoordMm(fit.cy) },
    diameterMm: roundCoordMm(fit.radius * 2),
  };
}
