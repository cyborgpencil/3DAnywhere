import type { Vec2Mm } from '@3da/core';
import { distanceMm, midpointMm, roundCoordMm } from './primitives';

export type ThreePointArcGeometry = {
  readonly centerMm: Vec2Mm;
  readonly radiusMm: number;
  readonly startAngleDeg: number;
  readonly endAngleDeg: number;
  readonly sweepDeg: number;
  readonly ccw: boolean;
  readonly chordMm: number;
  readonly sagittaMm: number;
  readonly isCollinear: boolean;
};

const COLLINEAR_EPS = 1e-6;

function normalizePositiveAngleRad(angleRad: number): number {
  const twoPi = Math.PI * 2;
  const mod = angleRad % twoPi;
  return mod < 0 ? mod + twoPi : mod;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

function solveCircleCenter(a: Vec2Mm, b: Vec2Mm, c: Vec2Mm): Vec2Mm | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) <= COLLINEAR_EPS) {
    return null;
  }
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const ux = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const uy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { x: ux, y: uy };
}

function computeUnitLeftNormal(startMm: Vec2Mm, endMm: Vec2Mm): Vec2Mm | null {
  const chord = distanceMm(startMm, endMm);
  if (chord <= COLLINEAR_EPS) {
    return null;
  }
  const dx = endMm.x - startMm.x;
  const dy = endMm.y - startMm.y;
  return { x: -dy / chord, y: dx / chord };
}

/** Computes circle center, radius, sweep, and direction for a 3-point arc. */
export function computeThreePointArc(
  startMm: Vec2Mm,
  endMm: Vec2Mm,
  throughMm: Vec2Mm,
): ThreePointArcGeometry {
  const chordMm = distanceMm(startMm, endMm);
  const mid = midpointMm(startMm, endMm);
  const center = solveCircleCenter(startMm, endMm, throughMm);
  if (!center) {
    return {
      centerMm: mid,
      radiusMm: 0,
      startAngleDeg: 0,
      endAngleDeg: 0,
      sweepDeg: 0,
      ccw: true,
      chordMm,
      sagittaMm: 0,
      isCollinear: true,
    };
  }

  const radiusMm = distanceMm(center, startMm);
  const aStart = Math.atan2(startMm.y - center.y, startMm.x - center.x);
  const aMid = Math.atan2(throughMm.y - center.y, throughMm.x - center.x);
  const aEnd = Math.atan2(endMm.y - center.y, endMm.x - center.x);

  const midRel = normalizePositiveAngleRad(aMid - aStart);
  const endRel = normalizePositiveAngleRad(aEnd - aStart);
  const ccw = midRel < endRel;
  const sweepRad = ccw ? endRel : Math.PI * 2 - endRel;

  const normal = computeUnitLeftNormal(startMm, endMm);
  const signedSagitta = normal
    ? Math.abs((throughMm.x - mid.x) * normal.x + (throughMm.y - mid.y) * normal.y)
    : 0;

  return {
    centerMm: { x: roundCoordMm(center.x), y: roundCoordMm(center.y) },
    radiusMm,
    startAngleDeg: toDegrees(aStart),
    endAngleDeg: toDegrees(aEnd),
    sweepDeg: toDegrees(sweepRad),
    ccw,
    chordMm,
    sagittaMm: signedSagitta,
    isCollinear: false,
  };
}

/** Computes the arc middle/through point from chord endpoints, sweep angle (deg), and side (+1/-1). */
export function computeArcThroughPointFromSweep(
  startMm: Vec2Mm,
  endMm: Vec2Mm,
  sweepDeg: number,
  side: 1 | -1,
): Vec2Mm {
  const normal = computeUnitLeftNormal(startMm, endMm);
  const mid = midpointMm(startMm, endMm);
  if (!normal) {
    return mid;
  }
  const chord = distanceMm(startMm, endMm);
  const clampedSweep = Math.max(1, Math.min(359, Math.abs(sweepDeg)));
  const sweepRad = (clampedSweep * Math.PI) / 180;
  const sagitta = (chord / 2) * Math.tan(sweepRad / 4);
  return {
    x: roundCoordMm(mid.x + side * normal.x * sagitta),
    y: roundCoordMm(mid.y + side * normal.y * sagitta),
  };
}

/** Computes the arc middle/through point from chord endpoints, radius (mm), and side (+1/-1). */
export function computeArcThroughPointFromRadius(
  startMm: Vec2Mm,
  endMm: Vec2Mm,
  radiusMm: number,
  side: 1 | -1,
  majorArc = false,
): Vec2Mm {
  const normal = computeUnitLeftNormal(startMm, endMm);
  const mid = midpointMm(startMm, endMm);
  if (!normal) {
    return mid;
  }
  const halfChord = distanceMm(startMm, endMm) / 2;
  const safeRadius = Math.max(halfChord, Math.abs(radiusMm));
  const apothem = Math.sqrt(Math.max(0, safeRadius * safeRadius - halfChord * halfChord));
  const sagitta = majorArc ? safeRadius + apothem : safeRadius - apothem;
  return {
    x: roundCoordMm(mid.x + side * normal.x * sagitta),
    y: roundCoordMm(mid.y + side * normal.y * sagitta),
  };
}

/** Samples points along an arc from start to end (inclusive). */
export function sampleArcPoints(arc: ThreePointArcGeometry, segments = 16): readonly Vec2Mm[] {
  if (arc.isCollinear || arc.radiusMm <= COLLINEAR_EPS) {
    return [];
  }
  const count = Math.max(2, segments);
  const startRad = (arc.startAngleDeg * Math.PI) / 180;
  const sweepRad = ((arc.ccw ? 1 : -1) * arc.sweepDeg * Math.PI) / 180;
  const points: Vec2Mm[] = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const angle = startRad + t * sweepRad;
    points.push({
      x: roundCoordMm(arc.centerMm.x + arc.radiusMm * Math.cos(angle)),
      y: roundCoordMm(arc.centerMm.y + arc.radiusMm * Math.sin(angle)),
    });
  }
  return points;
}

export type ThreePointCircleGeometry = {
  readonly centerMm: Vec2Mm;
  readonly diameterMm: number;
};

/** Computes exact circumcircle through 3 non-collinear points; returns null if collinear/coincident. */
export function computeThreePointCircle(
  a: Vec2Mm,
  b: Vec2Mm,
  c: Vec2Mm,
): ThreePointCircleGeometry | null {
  const center = solveCircleCenter(a, b, c);
  if (!center) {
    return null;
  }
  const radius = distanceMm(center, a);
  if (radius <= COLLINEAR_EPS) {
    return null;
  }
  return {
    centerMm: { x: roundCoordMm(center.x), y: roundCoordMm(center.y) },
    diameterMm: roundCoordMm(radius * 2),
  };
}

export type DerivedArcPoints = {
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly midMm: Vec2Mm;
  readonly centerMm: Vec2Mm;
  readonly radiusMm: number;
  readonly sweepDeg: number;
  readonly ccw: boolean;
};

/** Computes a center-point arc's end (on circle) and midpoint from center, start, and pointer. */
export function computeCenterArcFromPoints(
  centerMm: Vec2Mm,
  startMm: Vec2Mm,
  endHintMm: Vec2Mm,
  ccw = true,
): DerivedArcPoints | null {
  const radiusMm = distanceMm(centerMm, startMm);
  if (radiusMm <= COLLINEAR_EPS) {
    return null;
  }
  const aStart = Math.atan2(startMm.y - centerMm.y, startMm.x - centerMm.x);
  const aHint = Math.atan2(endHintMm.y - centerMm.y, endHintMm.x - centerMm.x);
  const relCcw = normalizePositiveAngleRad(aHint - aStart);
  const sweepRad = ccw ? relCcw : Math.PI * 2 - relCcw;
  if (sweepRad <= 1e-4 || sweepRad >= Math.PI * 2 - 1e-4) {
    return null;
  }
  const signedSweep = ccw ? sweepRad : -sweepRad;
  const endAngle = aStart + signedSweep;
  const midAngle = aStart + signedSweep / 2;
  return {
    startMm,
    endMm: {
      x: roundCoordMm(centerMm.x + radiusMm * Math.cos(endAngle)),
      y: roundCoordMm(centerMm.y + radiusMm * Math.sin(endAngle)),
    },
    midMm: {
      x: roundCoordMm(centerMm.x + radiusMm * Math.cos(midAngle)),
      y: roundCoordMm(centerMm.y + radiusMm * Math.sin(midAngle)),
    },
    centerMm,
    radiusMm: roundCoordMm(radiusMm),
    sweepDeg: roundCoordMm(toDegrees(sweepRad)),
    ccw,
  };
}

/** Computes a center-point arc from center, start, and explicit sweep angle (degrees). */
export function computeCenterArcFromSweep(
  centerMm: Vec2Mm,
  startMm: Vec2Mm,
  sweepDeg: number,
  ccw = true,
): DerivedArcPoints | null {
  const radiusMm = distanceMm(centerMm, startMm);
  if (radiusMm <= COLLINEAR_EPS) {
    return null;
  }
  const clamped = Math.max(1, Math.min(359, Math.abs(sweepDeg)));
  const sweepRad = (clamped * Math.PI) / 180;
  const signedSweep = ccw ? sweepRad : -sweepRad;
  const aStart = Math.atan2(startMm.y - centerMm.y, startMm.x - centerMm.x);
  const endAngle = aStart + signedSweep;
  const midAngle = aStart + signedSweep / 2;
  return {
    startMm,
    endMm: {
      x: roundCoordMm(centerMm.x + radiusMm * Math.cos(endAngle)),
      y: roundCoordMm(centerMm.y + radiusMm * Math.sin(endAngle)),
    },
    midMm: {
      x: roundCoordMm(centerMm.x + radiusMm * Math.cos(midAngle)),
      y: roundCoordMm(centerMm.y + radiusMm * Math.sin(midAngle)),
    },
    centerMm,
    radiusMm: roundCoordMm(radiusMm),
    sweepDeg: roundCoordMm(clamped),
    ccw,
  };
}

/**
 * Computes the unique circular arc starting at `startMm` tangent to `tangentDir` and ending at
 * `endMm`. Returns null when endpoints coincide or `endMm` is collinear with `tangentDir`.
 */
export function computeTangentArcFromVector(
  startMm: Vec2Mm,
  tangentDir: Vec2Mm,
  endMm: Vec2Mm,
): DerivedArcPoints | null {
  const tLen = Math.hypot(tangentDir.x, tangentDir.y);
  if (tLen <= COLLINEAR_EPS) {
    return null;
  }
  const tx = tangentDir.x / tLen;
  const ty = tangentDir.y / tLen;
  const nx = -ty;
  const ny = tx;
  const dx = endMm.x - startMm.x;
  const dy = endMm.y - startMm.y;
  const chordSq = dx * dx + dy * dy;
  if (chordSq <= COLLINEAR_EPS) {
    return null;
  }
  const denom = 2 * (dx * nx + dy * ny);
  if (Math.abs(denom) <= 1e-7) {
    return null;
  }
  const signedRadius = chordSq / denom;
  const radiusMm = Math.abs(signedRadius);
  if (radiusMm <= COLLINEAR_EPS || !Number.isFinite(radiusMm)) {
    return null;
  }
  const centerMm: Vec2Mm = {
    x: roundCoordMm(startMm.x + signedRadius * nx),
    y: roundCoordMm(startMm.y + signedRadius * ny),
  };
  const ccw = signedRadius > 0;
  const aStart = Math.atan2(startMm.y - centerMm.y, startMm.x - centerMm.x);
  const aEnd = Math.atan2(endMm.y - centerMm.y, endMm.x - centerMm.x);
  const sweepRad = ccw
    ? normalizePositiveAngleRad(aEnd - aStart)
    : normalizePositiveAngleRad(aStart - aEnd);
  if (sweepRad <= 1e-4 || sweepRad >= Math.PI * 2 - 1e-4) {
    return null;
  }
  const midAngle = aStart + (ccw ? sweepRad / 2 : -sweepRad / 2);
  return {
    startMm,
    endMm,
    midMm: {
      x: roundCoordMm(centerMm.x + radiusMm * Math.cos(midAngle)),
      y: roundCoordMm(centerMm.y + radiusMm * Math.sin(midAngle)),
    },
    centerMm,
    radiusMm: roundCoordMm(radiusMm),
    sweepDeg: roundCoordMm(toDegrees(sweepRad)),
    ccw,
  };
}
