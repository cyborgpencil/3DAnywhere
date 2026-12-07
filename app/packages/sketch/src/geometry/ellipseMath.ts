import type { Vec2Mm } from '@3da/core';
import { distanceMm, roundCoordMm } from './primitives';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const DEFAULT_ELLIPSE_SEGMENTS = 64;

export type NormalizedEllipseParams = {
  readonly majorRadiusMm: number;
  readonly minorRadiusMm: number;
  readonly angleDeg: number;
};

export type EllipseAxisEndpoints = {
  readonly majorPosMm: Vec2Mm;
  readonly majorNegMm: Vec2Mm;
  readonly minorPosMm: Vec2Mm;
  readonly minorNegMm: Vec2Mm;
};

/** Wraps an angle into `(-180, 180]`. */
export function normalizeAngleDeg(angleDeg: number): number {
  let deg = angleDeg % 360;
  if (deg <= -180) deg += 360;
  if (deg > 180) deg -= 360;
  return roundCoordMm(Object.is(deg, -0) ? 0 : deg);
}

/** Ensures `majorRadiusMm >= minorRadiusMm > 0`, rotating by 90° if swapped. */
export function normalizeEllipseRadii(
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
): NormalizedEllipseParams {
  const a = Math.abs(majorRadiusMm);
  const b = Math.abs(minorRadiusMm);
  if (b > a + 1e-6) {
    return {
      majorRadiusMm: roundCoordMm(b),
      minorRadiusMm: roundCoordMm(a),
      angleDeg: normalizeAngleDeg(angleDeg + 90),
    };
  }
  return {
    majorRadiusMm: roundCoordMm(a),
    minorRadiusMm: roundCoordMm(b),
    angleDeg: normalizeAngleDeg(angleDeg),
  };
}

/** Returns the positive and negative major/minor axis endpoints in sketch mm. */
export function ellipseAxisEndpointsMm(
  centerMm: Vec2Mm,
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
): EllipseAxisEndpoints {
  const rad = angleDeg * DEG_TO_RAD;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const vx = -uy;
  const vy = ux;
  return {
    majorPosMm: {
      x: roundCoordMm(centerMm.x + majorRadiusMm * ux),
      y: roundCoordMm(centerMm.y + majorRadiusMm * uy),
    },
    majorNegMm: {
      x: roundCoordMm(centerMm.x - majorRadiusMm * ux),
      y: roundCoordMm(centerMm.y - majorRadiusMm * uy),
    },
    minorPosMm: {
      x: roundCoordMm(centerMm.x + minorRadiusMm * vx),
      y: roundCoordMm(centerMm.y + minorRadiusMm * vy),
    },
    minorNegMm: {
      x: roundCoordMm(centerMm.x - minorRadiusMm * vx),
      y: roundCoordMm(centerMm.y - minorRadiusMm * vy),
    },
  };
}

/** Returns the first focus (`+major` direction) expected by planegcs `SketchEllipse`. */
export function ellipseFocus1Mm(
  centerMm: Vec2Mm,
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
): Vec2Mm {
  const norm = normalizeEllipseRadii(majorRadiusMm, minorRadiusMm, angleDeg);
  const c = Math.sqrt(
    Math.max(0, norm.majorRadiusMm * norm.majorRadiusMm - norm.minorRadiusMm * norm.minorRadiusMm),
  );
  const rad = norm.angleDeg * DEG_TO_RAD;
  return {
    x: roundCoordMm(centerMm.x + c * Math.cos(rad)),
    y: roundCoordMm(centerMm.y + c * Math.sin(rad)),
  };
}

/** Samples a closed CCW ellipse polyline (length `segments + 1`, `first === last`). */
export function sampleEllipsePoints(
  centerMm: Vec2Mm,
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
  segments = DEFAULT_ELLIPSE_SEGMENTS,
): readonly Vec2Mm[] {
  const a = Math.abs(majorRadiusMm);
  const b = Math.abs(minorRadiusMm);
  if (a <= 1e-6 || b <= 1e-6) return [];
  const count = Math.max(12, Math.round(segments));
  const rad = angleDeg * DEG_TO_RAD;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const pts: Vec2Mm[] = [];
  for (let i = 0; i < count; i += 1) {
    const theta = (2 * Math.PI * i) / count;
    const lx = a * Math.cos(theta);
    const ly = b * Math.sin(theta);
    pts.push({
      x: roundCoordMm(centerMm.x + lx * cosA - ly * sinA),
      y: roundCoordMm(centerMm.y + lx * sinA + ly * cosA),
    });
  }
  const first = pts[0];
  if (first) pts.push({ x: first.x, y: first.y });
  return pts;
}

/** Closest point on a sampled ellipse polyline and its Euclidean distance in mm. */
export function nearestPointOnEllipse(
  pointMm: Vec2Mm,
  centerMm: Vec2Mm,
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
  segments = DEFAULT_ELLIPSE_SEGMENTS,
): { readonly pointMm: Vec2Mm; readonly distanceMm: number } {
  const pts = sampleEllipsePoints(centerMm, majorRadiusMm, minorRadiusMm, angleDeg, segments);
  let bestPt = centerMm;
  let bestDist = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq <= 1e-12
        ? 0
        : Math.max(0, Math.min(1, ((pointMm.x - a.x) * dx + (pointMm.y - a.y) * dy) / lenSq));
    const proj = { x: roundCoordMm(a.x + t * dx), y: roundCoordMm(a.y + t * dy) };
    const d = distanceMm(pointMm, proj);
    if (d < bestDist) {
      bestDist = d;
      bestPt = proj;
    }
  }
  return { pointMm: bestPt, distanceMm: bestDist };
}

/** Exact axis-aligned bounding box of a rotated ellipse. */
export function ellipseBoundsMm(
  centerMm: Vec2Mm,
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
): { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number } {
  const rad = angleDeg * DEG_TO_RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const hx = Math.hypot(majorRadiusMm * c, minorRadiusMm * s);
  const hy = Math.hypot(majorRadiusMm * s, minorRadiusMm * c);
  return {
    minX: roundCoordMm(centerMm.x - hx),
    maxX: roundCoordMm(centerMm.x + hx),
    minY: roundCoordMm(centerMm.y - hy),
    maxY: roundCoordMm(centerMm.y + hy),
  };
}

/** Converts an axis-aligned corner box (`cornerA` .. `cornerB`) to normalized ellipse params. */
export function computeEllipseFromCornerBox(
  cornerA: Vec2Mm,
  cornerB: Vec2Mm,
): {
  readonly centerMm: Vec2Mm;
  readonly majorRadiusMm: number;
  readonly minorRadiusMm: number;
  readonly angleDeg: number;
} | null {
  const rx = Math.abs(cornerB.x - cornerA.x) * 0.5;
  const ry = Math.abs(cornerB.y - cornerA.y) * 0.5;
  if (rx <= 1e-6 || ry <= 1e-6) return null;
  const centerMm = {
    x: roundCoordMm((cornerA.x + cornerB.x) * 0.5),
    y: roundCoordMm((cornerA.y + cornerB.y) * 0.5),
  };
  const norm = normalizeEllipseRadii(rx, ry, 0);
  return { centerMm, ...norm };
}

/** Computes signed angle in degrees from `centerMm` toward `targetMm`. */
export function computeEllipseAngleDeg(centerMm: Vec2Mm, targetMm: Vec2Mm): number {
  return normalizeAngleDeg(
    Math.atan2(targetMm.y - centerMm.y, targetMm.x - centerMm.x) * RAD_TO_DEG,
  );
}
