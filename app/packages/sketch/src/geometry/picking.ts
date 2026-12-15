import type { NodeId, PickResult, SketchEntity, SketchNode, Vec2Mm } from '@3da/core';
import { computeThreePointArc } from './arcMath';
import { nearestPointOnEllipse } from './ellipseMath';
import { distanceMm } from './primitives';
import { sampleSplinePoints } from './splineMath';
import {
  nearestPointOnArc,
  nearestPointOnCircle,
  nearestPointOnSegment,
} from '../snapping/intersections';

export const DEFAULT_ENTITY_PICK_RADIUS_PX = 16;
export const DEFAULT_POINT_PICK_RADIUS_PX = 13;
/**
 * A curve this many pixels closer than a point wins. A short edge's middle is inside the
 * point radius, so without this the Dimension tool snaps to an endpoint instead of the edge.
 */
export const CURVE_BEATS_POINT_SLACK_PX = 4;

/** Orthogonal projection of pointMm onto the infinite line through a and b. */
export function projectPointOntoInfiniteLine(pointMm: Vec2Mm, a: Vec2Mm, b: Vec2Mm): Vec2Mm {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return a;
  }
  const t = ((pointMm.x - a.x) * dx + (pointMm.y - a.y) * dy) / lenSq;
  return { x: a.x + t * dx, y: a.y + t * dy };
}

/** Perpendicular distance from pointMm to the infinite line through a and b. */
export function pointToLineDistanceMm(pointMm: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const foot = projectPointOntoInfiniteLine(pointMm, a, b);
  return distanceMm(pointMm, foot);
}

function getPointPos(entities: Readonly<Record<NodeId, SketchEntity>>, id: NodeId): Vec2Mm | null {
  const ent = entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

function curveDistanceMm(sketch: SketchNode, entity: SketchEntity, pointMm: Vec2Mm): number | null {
  if (entity.kind === 'line') {
    const a = getPointPos(sketch.entities, entity.startPointId);
    const b = getPointPos(sketch.entities, entity.endPointId);
    return a && b ? distanceMm(pointMm, nearestPointOnSegment(pointMm, a, b)) : null;
  }
  if (entity.kind === 'circle') {
    const c = getPointPos(sketch.entities, entity.centerPointId);
    if (!c || entity.diameterMm <= 0) {
      return null;
    }
    return distanceMm(pointMm, nearestPointOnCircle(pointMm, c, entity.diameterMm / 2));
  }
  if (entity.kind === 'arc') {
    const s = getPointPos(sketch.entities, entity.startPointId);
    const e = getPointPos(sketch.entities, entity.endPointId);
    const m = getPointPos(sketch.entities, entity.midPointId);
    if (!s || !e || !m) {
      return null;
    }
    const geom = computeThreePointArc(s, e, m);
    if (geom.isCollinear) {
      return distanceMm(pointMm, nearestPointOnSegment(pointMm, s, e));
    }
    const nearest = nearestPointOnArc(pointMm, geom, s, e);
    return nearest ? distanceMm(pointMm, nearest) : null;
  }
  if (entity.kind === 'ellipse') {
    const c = getPointPos(sketch.entities, entity.centerPointId);
    if (!c || entity.majorRadiusMm <= 0 || entity.minorRadiusMm <= 0) {
      return null;
    }
    return nearestPointOnEllipse(
      pointMm,
      c,
      entity.majorRadiusMm,
      entity.minorRadiusMm,
      entity.angleDeg,
    ).distanceMm;
  }
  if (entity.kind === 'spline') {
    const rawPts = entity.controlPointIds
      .map((id) => getPointPos(sketch.entities, id))
      .filter((pt): pt is Vec2Mm => pt !== null);
    if (rawPts.length < 2) return null;
    const pts = sampleSplinePoints(rawPts, {
      mode: entity.curveMode ?? 'through',
      segmentsPerSpan: 10,
    });
    let best = Infinity;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      if (!a || !b) continue;
      best = Math.min(best, distanceMm(pointMm, nearestPointOnSegment(pointMm, a, b)));
    }
    return Number.isFinite(best) ? best : null;
  }
  return null;
}

/** Picks the nearest sketch point or curve (line, circle, arc) within screen-pixel tolerance. */
export function pickSketchEntity(
  sketch: SketchNode | null,
  pointMm: Vec2Mm,
  viewScalePxPerMm: number,
  pickRadiusPx = DEFAULT_ENTITY_PICK_RADIUS_PX,
): PickResult {
  if (!sketch) {
    return { nodeId: null, entityId: null };
  }
  const scale = Math.max(viewScalePxPerMm, 1e-6);
  const pointRadiusMm = Math.min(DEFAULT_POINT_PICK_RADIUS_PX, pickRadiusPx) / scale;
  let bestPointId: NodeId | null = null;
  let bestPointDist = pointRadiusMm;
  let bestPointIsRef = false;

  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'point') {
      continue;
    }
    const d = distanceMm(pointMm, { x: entity.xMm, y: entity.yMm });
    const isRef = entity.reference === true;
    const tied = bestPointId !== null && Math.abs(d - bestPointDist) <= 1e-6;
    const wins = tied ? bestPointIsRef || !isRef : d <= bestPointDist;
    if (wins) {
      bestPointDist = d;
      bestPointId = entity.id;
      bestPointIsRef = isRef;
    }
  }
  let bestCurveId: NodeId | null = null;
  let bestCurveDist = pickRadiusPx / scale;
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === 'point') {
      continue;
    }
    const d = curveDistanceMm(sketch, entity, pointMm);
    if (d !== null && d < bestCurveDist) {
      bestCurveDist = d;
      bestCurveId = entity.id;
    }
  }
  if (
    bestPointId !== null &&
    (bestCurveId === null || !curveBeatsPoint(bestPointDist, bestCurveDist, scale))
  ) {
    return { nodeId: sketch.id, entityId: bestPointId };
  }
  return bestCurveId !== null
    ? { nodeId: sketch.id, entityId: bestCurveId }
    : { nodeId: null, entityId: null };
}

function curveBeatsPoint(pointDistMm: number, curveDistMm: number, scale: number): boolean {
  return curveDistMm * scale + CURVE_BEATS_POINT_SLACK_PX < pointDistMm * scale;
}

const KIND_LABELS: Readonly<Record<SketchEntity['kind'], string>> = {
  point: 'Node',
  line: 'Line',
  circle: 'Circle',
  arc: 'Arc',
  spline: 'Spline',
  ellipse: 'Ellipse',
};

function formatReferenceLineEdgeName(
  sketch: SketchNode,
  target: SketchEntity & { kind: 'line' },
): string {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind !== 'point' || ent.reference !== true) continue;
    if (ent.xMm < minX) minX = ent.xMm;
    if (ent.xMm > maxX) maxX = ent.xMm;
    if (ent.yMm < minY) minY = ent.yMm;
    if (ent.yMm > maxY) maxY = ent.yMm;
  }
  const a = getPointPos(sketch.entities, target.startPointId);
  const b = getPointPos(sketch.entities, target.endPointId);
  if (a && b && Number.isFinite(minX)) {
    const tol = 1e-3;
    if (Math.abs(a.x - b.x) <= tol) {
      if (Math.abs(a.x - minX) <= tol) return 'Ref · left edge';
      if (Math.abs(a.x - maxX) <= tol) return 'Ref · right edge';
    }
    if (Math.abs(a.y - b.y) <= tol) {
      if (Math.abs(a.y - maxY) <= tol) return 'Ref · top edge';
      if (Math.abs(a.y - minY) <= tol) return 'Ref · bottom edge';
    }
  }
  let idx = 0;
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'line' && ent.reference === true) {
      idx += 1;
      if (ent.id === target.id) return `Ref · edge ${String(idx)}`;
    }
  }
  return 'Ref · edge 1';
}

function formatReferencePointName(sketch: SketchNode, targetId: NodeId): string {
  const refCircles = Object.values(sketch.entities).filter(
    (ent) => ent.kind === 'circle' && ent.reference === true,
  );
  const circleIdx = refCircles.findIndex(
    (ent) => ent.kind === 'circle' && ent.centerPointId === targetId,
  );
  if (circleIdx >= 0) {
    return refCircles.length === 1 ? 'Ref · center' : `Ref · center ${String(circleIdx + 1)}`;
  }
  let idx = 0;
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point' && ent.reference === true) {
      idx += 1;
      if (ent.id === targetId) return `Ref · corner ${String(idx)}`;
    }
  }
  return 'Ref · corner 1';
}

function formatReferenceEntityName(sketch: SketchNode, target: SketchEntity): string {
  if (target.kind === 'line') {
    return formatReferenceLineEdgeName(sketch, target);
  }
  if (target.kind === 'point') {
    return formatReferencePointName(sketch, target.id);
  }
  let idx = 0;
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === target.kind && ent.reference === true) {
      idx += 1;
      if (ent.id === target.id) {
        return `Ref · ${KIND_LABELS[target.kind]} ${String(idx)}`;
      }
    }
  }
  return `Ref · ${KIND_LABELS[target.kind]} 1`;
}

/** Returns a deterministic human-readable label for a sketch entity (e.g. "Line 3", "Node 1"). */
export function getEntityDisplayName(sketch: SketchNode | null, entityId: NodeId): string {
  if (!sketch) {
    return entityId;
  }
  const target = sketch.entities[entityId];
  if (!target) {
    return entityId;
  }
  if (target.reference === true) {
    return formatReferenceEntityName(sketch, target);
  }
  let index = 0;
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind === target.kind && entity.reference !== true) {
      index += 1;
      if (entity.id === entityId) {
        return `${KIND_LABELS[target.kind]} ${String(index)}`;
      }
    }
  }
  return `${KIND_LABELS[target.kind]} 1`;
}
