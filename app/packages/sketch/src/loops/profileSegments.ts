import type { NodeId, Vec2Mm } from '@3da/core';
import { computeThreePointArc } from '../geometry/arcMath';
import { roundCoordMm } from '../geometry/primitives';

export type ProfileSegmentMm =
  | { readonly kind: 'line'; readonly endMm: Vec2Mm; readonly entityId?: NodeId | undefined }
  | { readonly kind: 'arc'; readonly midMm: Vec2Mm; readonly endMm: Vec2Mm }
  | { readonly kind: 'circle'; readonly centerMm: Vec2Mm; readonly radiusMm: number };

export type ProfilePathSegmentsMm = {
  readonly startMm?: Vec2Mm | undefined;
  readonly segmentsMm: readonly ProfileSegmentMm[];
};

export type WalkSegmentEdge = {
  readonly kind: 'line' | 'arc' | 'spline';
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly midMm?: Vec2Mm | undefined;
  readonly pointsMm?: readonly Vec2Mm[] | undefined;
  readonly reversed: boolean;
  readonly entityId?: NodeId | undefined;
};

const COLLINEAR_EPS = 1e-6;
const TWO_PI = Math.PI * 2;
const CARDINAL_ANGLES = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2] as const;

function normPosAngle(rad: number): number {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

function isAngleOnArc(angleRad: number, startDeg: number, sweepDeg: number, ccw: boolean): boolean {
  const start = normPosAngle((startDeg * Math.PI) / 180);
  const sweep = (sweepDeg * Math.PI) / 180;
  const rel = ccw ? normPosAngle(angleRad - start) : normPosAngle(start - angleRad);
  return rel <= sweep + 1e-9;
}

/** Builds ordered line and three-point arc segments from a directed edge walk. */
export function buildSegmentsFromWalk(walk: readonly WalkSegmentEdge[]): ProfilePathSegmentsMm {
  const first = walk[0];
  if (!first) {
    return { segmentsMm: [] };
  }
  const startMm = first.reversed ? first.endMm : first.startMm;
  const segmentsMm: ProfileSegmentMm[] = [];
  for (const edge of walk) {
    const travStart = edge.reversed ? edge.endMm : edge.startMm;
    const travEnd = edge.reversed ? edge.startMm : edge.endMm;
    if (edge.kind === 'spline' && edge.pointsMm && edge.pointsMm.length >= 2) {
      const pts = edge.reversed ? [...edge.pointsMm].reverse() : edge.pointsMm;
      let prev = pts[0] ?? travStart;
      for (let i = 1; i < pts.length; i += 1) {
        const pt = pts[i];
        if (!pt || Math.hypot(pt.x - prev.x, pt.y - prev.y) <= 1e-9) continue;
        segmentsMm.push({
          kind: 'line',
          endMm: pt,
          ...(edge.entityId !== undefined ? { entityId: edge.entityId } : {}),
        });
        prev = pt;
      }
      continue;
    }
    if (edge.kind === 'arc' && edge.midMm !== undefined) {
      const geom = computeThreePointArc(travStart, travEnd, edge.midMm);
      if (!geom.isCollinear && geom.radiusMm > COLLINEAR_EPS) {
        segmentsMm.push({ kind: 'arc', midMm: edge.midMm, endMm: travEnd });
        continue;
      }
    }
    segmentsMm.push({
      kind: 'line',
      endMm: travEnd,
      ...(edge.entityId !== undefined ? { entityId: edge.entityId } : {}),
    });
  }
  return { startMm, segmentsMm };
}

/** Samples a full circle into a closed polygon for 2D SVG display and hit-testing. */
export function sampleCirclePolygonMm(center: Vec2Mm, radius: number, segments = 24): Vec2Mm[] {
  const pts: Vec2Mm[] = [];
  for (let i = 0; i < segments; i += 1) {
    const a = (i / segments) * TWO_PI;
    pts.push({
      x: roundCoordMm(center.x + radius * Math.cos(a)),
      y: roundCoordMm(center.y + radius * Math.sin(a)),
    });
  }
  return pts;
}

/** Builds a single-segment path descriptor for a full circle. */
export function buildCircleProfileSegments(
  centerMm: Vec2Mm,
  radiusMm: number,
): ProfilePathSegmentsMm {
  return {
    segmentsMm: [{ kind: 'circle', centerMm, radiusMm }],
  };
}

/** Computes exact signed area (CCW positive) from lines, 3-point arcs, or a full circle. */
export function computeProfileSignedAreaMm2(path: ProfilePathSegmentsMm): number {
  const firstSeg = path.segmentsMm[0];
  if (path.segmentsMm.length === 1 && firstSeg?.kind === 'circle') {
    return firstSeg.radiusMm > 0 ? Math.PI * firstSeg.radiusMm * firstSeg.radiusMm : 0;
  }
  if (!path.startMm || path.segmentsMm.length === 0) {
    return 0;
  }
  let cur = path.startMm;
  let signedArea = 0;
  for (const seg of path.segmentsMm) {
    if (seg.kind === 'circle') {
      continue;
    }
    signedArea += (cur.x * seg.endMm.y - seg.endMm.x * cur.y) / 2;
    if (seg.kind === 'arc') {
      const geom = computeThreePointArc(cur, seg.endMm, seg.midMm);
      if (!geom.isCollinear && geom.radiusMm > COLLINEAR_EPS) {
        const sweepRad = (geom.sweepDeg * Math.PI) / 180;
        const cap = 0.5 * geom.radiusMm * geom.radiusMm * (sweepRad - Math.sin(sweepRad));
        signedArea += geom.ccw ? cap : -cap;
      }
    }
    cur = seg.endMm;
  }
  if (Math.hypot(cur.x - path.startMm.x, cur.y - path.startMm.y) > 1e-9) {
    signedArea += (cur.x * path.startMm.y - path.startMm.x * cur.y) / 2;
  }
  return signedArea;
}

/** Computes exact unsigned area (mm²) from analytic segments. */
export function computeProfileAreaMm2(path: ProfilePathSegmentsMm): number {
  return Math.abs(computeProfileSignedAreaMm2(path));
}

/** Computes exact 2D bounding box from analytic segments, seeding with fallback points. */
export function computeProfileBoundsMm(
  path: ProfilePathSegmentsMm | undefined,
  fallbackPoints: readonly Vec2Mm[],
): { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number } {
  const samples: Vec2Mm[] = [...fallbackPoints];
  if (path) {
    if (path.startMm) {
      samples.push(path.startMm);
    }
    let cur = path.startMm;
    for (const seg of path.segmentsMm) {
      if (seg.kind === 'circle') {
        samples.push(
          { x: seg.centerMm.x - seg.radiusMm, y: seg.centerMm.y - seg.radiusMm },
          { x: seg.centerMm.x + seg.radiusMm, y: seg.centerMm.y + seg.radiusMm },
        );
        continue;
      }
      samples.push(seg.endMm);
      if (seg.kind === 'arc' && cur) {
        const geom = computeThreePointArc(cur, seg.endMm, seg.midMm);
        if (!geom.isCollinear && geom.radiusMm > COLLINEAR_EPS) {
          for (const angle of CARDINAL_ANGLES) {
            if (isAngleOnArc(angle, geom.startAngleDeg, geom.sweepDeg, geom.ccw)) {
              samples.push({
                x: roundCoordMm(geom.centerMm.x + geom.radiusMm * Math.cos(angle)),
                y: roundCoordMm(geom.centerMm.y + geom.radiusMm * Math.sin(angle)),
              });
            }
          }
        }
      }
      cur = seg.endMm;
    }
  }
  const first = samples[0] ?? { x: 0, y: 0 };
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;
  for (const p of samples) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}
