import type {
  IdGenerator,
  NodeId,
  SketchArcEntity,
  SketchLineEntity,
  SketchNode,
  Vec2Mm,
} from '@3da/core';
import {
  circleCircleIntersections,
  isAngleOnArc,
  segmentCircleIntersections,
} from '../snapping/intersections';
import { computeThreePointArc, type ThreePointArcGeometry } from './arcMath';
import { distanceMm, roundCoordMm } from './primitives';
import { finalizeTrimPatch } from './trimPatch';
import {
  angleDegFromCenter,
  buildPreviewArcFromGeom,
  createBoundaryResolver,
  getPointMm,
  makePointEntity,
  normalizePositiveDeg,
  pointOnCircleAtDeg,
  resolveBoundaryPoint,
  type Cutter,
  type TrimCandidate,
  type TrimCleanUp,
} from './trimShared';

type RayHit = {
  readonly dist: number;
  readonly posMm: Vec2Mm;
  readonly cutterId: NodeId;
  readonly existingPointId?: NodeId | undefined;
};

function findNearestRayHit(origin: Vec2Mm, dir: Vec2Mm, cutters: readonly Cutter[]): RayHit | null {
  let best: RayHit | null = null;
  const consider = (
    dist: number,
    posMm: Vec2Mm,
    cutterId: NodeId,
    existingPointId?: NodeId,
  ): void => {
    if (dist <= 1e-3) return;
    if (!best || dist < best.dist) best = { dist, posMm, cutterId, existingPointId };
  };

  for (const c of cutters) {
    if (c.kind === 'line') {
      const dbx = c.endMm.x - c.startMm.x;
      const dby = c.endMm.y - c.startMm.y;
      const denom = dir.x * dby - dir.y * dbx;
      if (Math.abs(denom) <= 1e-8) continue;
      const dx = c.startMm.x - origin.x;
      const dy = c.startMm.y - origin.y;
      const t = (dx * dby - dy * dbx) / denom;
      const u = (dx * dir.y - dy * dir.x) / denom;
      if (t > 1e-3 && u >= -1e-4 && u <= 1 + 1e-4) {
        const hit = {
          x: roundCoordMm(origin.x + t * dir.x),
          y: roundCoordMm(origin.y + t * dir.y),
        };
        const existingPt =
          distanceMm(hit, c.startMm) <= 1e-3
            ? c.startPointId
            : distanceMm(hit, c.endMm) <= 1e-3
              ? c.endPointId
              : undefined;
        consider(t, hit, c.id, existingPt);
      }
    } else {
      const center = c.kind === 'circle' ? c.centerMm : c.geom.centerMm;
      const radius = c.kind === 'circle' ? c.radiusMm : c.geom.radiusMm;
      const fx = origin.x - center.x;
      const fy = origin.y - center.y;
      const b = 2 * (fx * dir.x + fy * dir.y);
      const q = fx * fx + fy * fy - radius * radius;
      const disc = b * b - 4 * q;
      if (disc < -1e-6) continue;
      const sqrtDisc = Math.sqrt(Math.max(0, disc));
      for (const t of [(-b - sqrtDisc) / 2, (-b + sqrtDisc) / 2]) {
        if (t <= 1e-3) continue;
        const hit = {
          x: roundCoordMm(origin.x + t * dir.x),
          y: roundCoordMm(origin.y + t * dir.y),
        };
        if (c.kind === 'circle' || isAngleOnArc(c.geom, hit)) consider(t, hit, c.id);
      }
    }
  }
  return best;
}

export function buildLineExtendCandidate(
  sketch: SketchNode,
  line: SketchLineEntity,
  clickMm: Vec2Mm,
  cutters: readonly Cutter[],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate | null {
  const a = getPointMm(sketch, line.startPointId);
  const b = getPointMm(sketch, line.endPointId);
  if (!a || !b) return null;
  const len = distanceMm(a, b);
  if (len <= 1e-6) return null;

  const extendEnd = distanceMm(clickMm, a) < distanceMm(clickMm, b) ? 'start' : 'end';
  const origin = extendEnd === 'start' ? a : b;
  const dir =
    extendEnd === 'start'
      ? { x: (a.x - b.x) / len, y: (a.y - b.y) / len }
      : { x: (b.x - a.x) / len, y: (b.y - a.y) / len };

  const hit = findNearestRayHit(origin, dir, cutters);
  if (!hit) return null;

  const resolver = createBoundaryResolver(sketch, cleanUp, nextId);
  const newEndPtId = resolveBoundaryPoint(resolver, hit.posMm, hit.cutterId, hit.existingPointId);
  const oldPtId = extendEnd === 'start' ? line.startPointId : line.endPointId;
  const replaceLine =
    extendEnd === 'start'
      ? { id: line.id, startPointId: newEndPtId, endPointId: line.endPointId }
      : { id: line.id, startPointId: line.startPointId, endPointId: newEndPtId };

  return {
    targetId: line.id,
    mode: 'extend',
    patch: finalizeTrimPatch(sketch, {
      targetId: line.id,
      targetLengthChanged: true,
      candidateDropPointIds: [oldPtId],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      replaceLines: [replaceLine],
    }),
    previewSegments: [
      {
        startMm: origin,
        endMm: hit.posMm,
        construction: line.construction,
        dashed: true,
        tone: 'extend',
      },
    ],
    previewCircles: [],
    previewArcs: [],
    previewPoints: [{ positionMm: hit.posMm, style: 'snap', tone: 'muted' }],
    statusLabel: 'Extend 1 end',
  };
}

type ArcExtHit = {
  readonly deltaDeg: number;
  readonly posMm: Vec2Mm;
  readonly cutterId: NodeId;
  readonly existingPointId?: NodeId | undefined;
};

function findNearestArcExtensionHit(
  geom: ThreePointArcGeometry,
  extendSide: 'start' | 'end',
  maxExtDeg: number,
  cutters: readonly Cutter[],
): ArcExtHit | null {
  let best: ArcExtHit | null = null;
  const consider = (posMm: Vec2Mm, cutterId: NodeId, existingPointId?: NodeId): void => {
    if (Math.abs(distanceMm(posMm, geom.centerMm) - geom.radiusMm) > 2e-3) return;
    if (isAngleOnArc(geom, posMm)) return;
    const hitDeg = angleDegFromCenter(geom.centerMm, posMm);
    const deltaDeg =
      extendSide === 'end'
        ? geom.ccw
          ? normalizePositiveDeg(hitDeg - geom.endAngleDeg)
          : normalizePositiveDeg(geom.endAngleDeg - hitDeg)
        : geom.ccw
          ? normalizePositiveDeg(geom.startAngleDeg - hitDeg)
          : normalizePositiveDeg(hitDeg - geom.startAngleDeg);
    if (deltaDeg <= 0.05 || deltaDeg >= maxExtDeg) return;
    if (!best || deltaDeg < best.deltaDeg) best = { deltaDeg, posMm, cutterId, existingPointId };
  };

  for (const c of cutters) {
    if (c.kind === 'line') {
      for (const hit of segmentCircleIntersections(
        c.startMm,
        c.endMm,
        geom.centerMm,
        geom.radiusMm,
      )) {
        consider(hit, c.id);
      }
      consider(c.startMm, c.id, c.startPointId);
      consider(c.endMm, c.id, c.endPointId);
    } else if (c.kind === 'circle') {
      for (const hit of circleCircleIntersections(
        geom.centerMm,
        geom.radiusMm,
        c.centerMm,
        c.radiusMm,
      )) {
        consider(hit, c.id);
      }
    } else {
      for (const hit of circleCircleIntersections(
        geom.centerMm,
        geom.radiusMm,
        c.geom.centerMm,
        c.geom.radiusMm,
      )) {
        if (isAngleOnArc(c.geom, hit)) consider(hit, c.id);
      }
    }
  }
  return best;
}

export function buildArcExtendCandidate(
  sketch: SketchNode,
  arc: SketchArcEntity,
  clickMm: Vec2Mm,
  cutters: readonly Cutter[],
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
): TrimCandidate | null {
  const s = getPointMm(sketch, arc.startPointId);
  const e = getPointMm(sketch, arc.endPointId);
  const m = getPointMm(sketch, arc.midPointId);
  if (!s || !e || !m) return null;
  const geom = computeThreePointArc(s, e, m);
  if (geom.isCollinear || geom.radiusMm <= 1e-6) return null;

  const extendSide = distanceMm(clickMm, s) < distanceMm(clickMm, e) ? 'start' : 'end';
  const maxExtDeg = Math.max(0, 360 - geom.sweepDeg - 0.5);
  if (maxExtDeg <= 0.1) return null;

  const hit = findNearestArcExtensionHit(geom, extendSide, maxExtDeg, cutters);
  if (!hit) return null;

  const resolver = createBoundaryResolver(sketch, cleanUp, nextId);
  const newEndId = resolveBoundaryPoint(resolver, hit.posMm, hit.cutterId, hit.existingPointId);
  const newSweep = geom.sweepDeg + hit.deltaDeg;
  const extStartDeg =
    extendSide === 'start'
      ? geom.ccw
        ? geom.startAngleDeg - hit.deltaDeg
        : geom.startAngleDeg + hit.deltaDeg
      : geom.startAngleDeg;
  const fullMidDeg = geom.ccw ? extStartDeg + newSweep / 2 : extStartDeg - newSweep / 2;
  const newMidId = nextId();
  resolver.addEntities.push(
    makePointEntity(newMidId, pointOnCircleAtDeg(geom.centerMm, geom.radiusMm, fullMidDeg)),
  );

  const pvStart = extendSide === 'start' ? hit.posMm : e;
  const pvEnd = extendSide === 'start' ? s : hit.posMm;
  const pvMidDeg =
    extendSide === 'start'
      ? geom.ccw
        ? geom.startAngleDeg - hit.deltaDeg / 2
        : geom.startAngleDeg + hit.deltaDeg / 2
      : geom.ccw
        ? geom.endAngleDeg + hit.deltaDeg / 2
        : geom.endAngleDeg - hit.deltaDeg / 2;
  const pvGeom = computeThreePointArc(
    pvStart,
    pvEnd,
    pointOnCircleAtDeg(geom.centerMm, geom.radiusMm, pvMidDeg),
  );
  const oldEndId = extendSide === 'start' ? arc.startPointId : arc.endPointId;

  return {
    targetId: arc.id,
    mode: 'extend',
    patch: finalizeTrimPatch(sketch, {
      targetId: arc.id,
      targetLengthChanged: true,
      candidateDropPointIds: [oldEndId, arc.midPointId],
      addEntities: resolver.addEntities,
      addConstraints: resolver.addConstraints,
      replaceArcs: [
        {
          id: arc.id,
          startPointId: extendSide === 'start' ? newEndId : arc.startPointId,
          endPointId: extendSide === 'end' ? newEndId : arc.endPointId,
          midPointId: newMidId,
        },
      ],
    }),
    previewSegments: [],
    previewCircles: [],
    previewArcs: pvGeom.isCollinear ? [] : [buildPreviewArcFromGeom(pvGeom, 'extend', true)],
    previewPoints: [{ positionMm: hit.posMm, style: 'snap', tone: 'muted' }],
    statusLabel: 'Extend 1 end',
  };
}
