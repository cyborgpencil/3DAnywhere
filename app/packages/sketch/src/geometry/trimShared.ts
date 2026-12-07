import type {
  IdGenerator,
  NodeId,
  PreviewArc,
  PreviewCircle,
  PreviewPoint,
  PreviewSegment,
  SketchConstraint,
  SketchEntity,
  SketchNode,
  SketchPointEntity,
  SketchTrimPatch,
  Vec2Mm,
} from '@3da/core';
import {
  circleCircleIntersections,
  isAngleOnArc,
  segmentCircleIntersections,
  segmentSegmentIntersection,
} from '../snapping/intersections';
import { computeThreePointArc, type ThreePointArcGeometry } from './arcMath';
import { distanceMm, roundCoordMm } from './primitives';

export type TrimMode = 'trim' | 'extend';
export type TrimCleanUp = 'merge-nodes' | 'keep-nodes';

export type TrimFindOptions = {
  readonly mode: TrimMode;
  readonly cleanUp: TrimCleanUp;
  readonly pickRadiusMm?: number | undefined;
  readonly preferredTargetId?: NodeId | null | undefined;
};

export type TrimCandidate = {
  readonly targetId: NodeId;
  readonly mode: TrimMode;
  readonly patch: SketchTrimPatch;
  readonly previewSegments: readonly PreviewSegment[];
  readonly previewCircles: readonly PreviewCircle[];
  readonly previewArcs: readonly PreviewArc[];
  readonly previewPoints: readonly PreviewPoint[];
  readonly statusLabel: string;
};

export type DragTrimPlan = {
  readonly patch: SketchTrimPatch;
  readonly removedCount: number;
};

export type CutterLine = {
  readonly id: NodeId;
  readonly kind: 'line';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
};

export type CutterCircle = {
  readonly id: NodeId;
  readonly kind: 'circle';
  readonly centerMm: Vec2Mm;
  readonly radiusMm: number;
};

export type CutterArc = {
  readonly id: NodeId;
  readonly kind: 'arc';
  readonly startPointId: NodeId;
  readonly endPointId: NodeId;
  readonly startMm: Vec2Mm;
  readonly endMm: Vec2Mm;
  readonly midMm: Vec2Mm;
  readonly geom: ThreePointArcGeometry;
};

export type Cutter = CutterLine | CutterCircle | CutterArc;

export type CurveCut = {
  readonly param: number;
  readonly posMm: Vec2Mm;
  readonly cutterId: NodeId;
  readonly existingPointId?: NodeId | undefined;
};

export const CUT_EPS = 1e-4;
const NODE_MERGE_TOL_MM = 0.05;

export function getPointMm(sketch: SketchNode, id: NodeId): Vec2Mm | null {
  const ent = sketch.entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

export function normalizePositiveDeg(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function angleDegFromCenter(center: Vec2Mm, point: Vec2Mm): number {
  return normalizePositiveDeg((Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI);
}

export function pointOnCircleAtDeg(center: Vec2Mm, radius: number, angleDeg: number): Vec2Mm {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: roundCoordMm(center.x + radius * Math.cos(rad)),
    y: roundCoordMm(center.y + radius * Math.sin(rad)),
  };
}

export function makePointEntity(id: NodeId, posMm: Vec2Mm): SketchPointEntity {
  return {
    id,
    kind: 'point',
    xMm: roundCoordMm(posMm.x),
    yMm: roundCoordMm(posMm.y),
    construction: false,
  };
}

export function arcParamForPoint(geom: ThreePointArcGeometry, pt: Vec2Mm): number {
  const angleDeg = angleDegFromCenter(geom.centerMm, pt);
  const rel = geom.ccw
    ? normalizePositiveDeg(angleDeg - geom.startAngleDeg)
    : normalizePositiveDeg(geom.startAngleDeg - angleDeg);
  return geom.sweepDeg > 1e-6 ? rel / geom.sweepDeg : 0;
}

export function arcPointAtParam(geom: ThreePointArcGeometry, u: number): Vec2Mm {
  const delta = geom.sweepDeg * u;
  const deg = geom.ccw ? geom.startAngleDeg + delta : geom.startAngleDeg - delta;
  return pointOnCircleAtDeg(geom.centerMm, geom.radiusMm, deg);
}

export function buildPreviewArcFromGeom(
  geom: ThreePointArcGeometry,
  tone: PreviewArc['tone'],
  dashed: boolean,
): PreviewArc {
  const startMm = arcPointAtParam(geom, 0);
  const midMm = arcPointAtParam(geom, 0.5);
  const endMm = arcPointAtParam(geom, 1);
  return {
    startMm,
    midMm,
    endMm,
    centerMm: geom.centerMm,
    radiusMm: geom.radiusMm,
    sweepDeg: geom.sweepDeg,
    dashed,
    tone,
  };
}

export function collectCutters(sketch: SketchNode, excludeId: NodeId): readonly Cutter[] {
  const cutters: Cutter[] = [];
  for (const entity of Object.values(sketch.entities)) {
    if (entity.id === excludeId) continue;
    if (entity.kind === 'line') {
      const s = getPointMm(sketch, entity.startPointId);
      const e = getPointMm(sketch, entity.endPointId);
      if (s && e && distanceMm(s, e) > 1e-6) {
        cutters.push({
          id: entity.id,
          kind: 'line',
          startPointId: entity.startPointId,
          endPointId: entity.endPointId,
          startMm: s,
          endMm: e,
        });
      }
    } else if (entity.kind === 'circle') {
      const c = getPointMm(sketch, entity.centerPointId);
      const radiusMm = entity.diameterMm / 2;
      if (c && radiusMm > 1e-6) {
        cutters.push({ id: entity.id, kind: 'circle', centerMm: c, radiusMm });
      }
    } else if (entity.kind === 'arc') {
      const s = getPointMm(sketch, entity.startPointId);
      const e = getPointMm(sketch, entity.endPointId);
      const m = getPointMm(sketch, entity.midPointId);
      if (!s || !e || !m) continue;
      const geom = computeThreePointArc(s, e, m);
      if (!geom.isCollinear && geom.radiusMm > 1e-6) {
        cutters.push({
          id: entity.id,
          kind: 'arc',
          startPointId: entity.startPointId,
          endPointId: entity.endPointId,
          startMm: s,
          endMm: e,
          midMm: m,
          geom,
        });
      }
    }
  }
  return cutters;
}

export function projectParamOnSegment(pt: Vec2Mm, a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) return 0;
  return ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq;
}

function deduplicateCuts(cuts: readonly CurveCut[], minParamGap = 1e-3): readonly CurveCut[] {
  const sorted = [...cuts].sort((a, b) => a.param - b.param);
  const out: CurveCut[] = [];
  for (const cut of sorted) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(cut.param - prev.param) < minParamGap) {
      if (!prev.existingPointId && cut.existingPointId) {
        out[out.length - 1] = cut;
      }
      continue;
    }
    out.push(cut);
  }
  return out;
}

export function collectLineCuts(
  a: Vec2Mm,
  b: Vec2Mm,
  cutters: readonly Cutter[],
): readonly CurveCut[] {
  if (distanceMm(a, b) <= 1e-6) return [];
  const cuts: CurveCut[] = [];

  const maybePush = (posMm: Vec2Mm, cutterId: NodeId, existingPointId?: NodeId): void => {
    const t = projectParamOnSegment(posMm, a, b);
    if (t <= CUT_EPS || t >= 1 - CUT_EPS) return;
    const onSeg = {
      x: roundCoordMm(a.x + t * (b.x - a.x)),
      y: roundCoordMm(a.y + t * (b.y - a.y)),
    };
    if (distanceMm(onSeg, posMm) > 2e-3) return;
    cuts.push({ param: t, posMm: onSeg, cutterId, existingPointId });
  };

  for (const c of cutters) {
    if (c.kind === 'line') {
      const hit = segmentSegmentIntersection(a, b, c.startMm, c.endMm);
      if (hit) maybePush(hit, c.id);
      maybePush(c.startMm, c.id, c.startPointId);
      maybePush(c.endMm, c.id, c.endPointId);
    } else if (c.kind === 'circle') {
      for (const hit of segmentCircleIntersections(a, b, c.centerMm, c.radiusMm)) {
        maybePush(hit, c.id);
      }
    } else {
      for (const hit of segmentCircleIntersections(a, b, c.geom.centerMm, c.geom.radiusMm)) {
        if (isAngleOnArc(c.geom, hit)) maybePush(hit, c.id);
      }
      maybePush(c.startMm, c.id, c.startPointId);
      maybePush(c.endMm, c.id, c.endPointId);
    }
  }
  return deduplicateCuts(cuts);
}

export function collectCircleLikeCuts(
  center: Vec2Mm,
  radius: number,
  arcGeom: ThreePointArcGeometry | null,
  cutters: readonly Cutter[],
): readonly CurveCut[] {
  const cuts: CurveCut[] = [];
  const maybePush = (posMm: Vec2Mm, cutterId: NodeId, existingPointId?: NodeId): void => {
    if (Math.abs(distanceMm(posMm, center) - radius) > 2e-3) return;
    if (arcGeom) {
      if (!isAngleOnArc(arcGeom, posMm)) return;
      const u = arcParamForPoint(arcGeom, posMm);
      if (u <= CUT_EPS || u >= 1 - CUT_EPS) return;
      cuts.push({ param: u, posMm, cutterId, existingPointId });
    } else {
      cuts.push({
        param: angleDegFromCenter(center, posMm) / 360,
        posMm,
        cutterId,
        existingPointId,
      });
    }
  };

  for (const c of cutters) {
    if (c.kind === 'line') {
      for (const hit of segmentCircleIntersections(c.startMm, c.endMm, center, radius)) {
        maybePush(hit, c.id);
      }
      maybePush(c.startMm, c.id, c.startPointId);
      maybePush(c.endMm, c.id, c.endPointId);
    } else if (c.kind === 'circle') {
      for (const hit of circleCircleIntersections(center, radius, c.centerMm, c.radiusMm)) {
        maybePush(hit, c.id);
      }
    } else {
      for (const hit of circleCircleIntersections(
        center,
        radius,
        c.geom.centerMm,
        c.geom.radiusMm,
      )) {
        if (isAngleOnArc(c.geom, hit)) maybePush(hit, c.id);
      }
      maybePush(c.startMm, c.id, c.startPointId);
      maybePush(c.endMm, c.id, c.endPointId);
    }
  }
  return deduplicateCuts(cuts);
}

export type BoundaryResolverState = {
  readonly sketch: SketchNode;
  readonly cleanUp: TrimCleanUp;
  readonly nextId: IdGenerator;
  readonly addEntities: SketchEntity[];
  readonly addConstraints: SketchConstraint[];
  readonly scheduledRemoveIds: ReadonlySet<NodeId>;
};

export function createBoundaryResolver(
  sketch: SketchNode,
  cleanUp: TrimCleanUp,
  nextId: IdGenerator,
  scheduledRemoveIds: ReadonlySet<NodeId> = new Set(),
): BoundaryResolverState {
  return {
    sketch,
    cleanUp,
    nextId,
    addEntities: [],
    addConstraints: [],
    scheduledRemoveIds,
  };
}

function findExistingPointNear(state: BoundaryResolverState, posMm: Vec2Mm): NodeId | null {
  let bestId: NodeId | null = null;
  let bestDist = NODE_MERGE_TOL_MM;
  for (const ent of state.addEntities) {
    if (ent.kind !== 'point') continue;
    const d = distanceMm({ x: ent.xMm, y: ent.yMm }, posMm);
    if (d <= bestDist) {
      bestDist = d;
      bestId = ent.id;
    }
  }
  for (const ent of Object.values(state.sketch.entities)) {
    if (ent.kind !== 'point' || state.scheduledRemoveIds.has(ent.id)) continue;
    const d = distanceMm({ x: ent.xMm, y: ent.yMm }, posMm);
    if (d <= bestDist) {
      bestDist = d;
      bestId = ent.id;
    }
  }
  return bestId;
}

function pointBelongsToEntity(sketch: SketchNode, pointId: NodeId, entityId: NodeId): boolean {
  const ent = sketch.entities[entityId];
  if (!ent) return false;
  if (ent.kind === 'line') return ent.startPointId === pointId || ent.endPointId === pointId;
  if (ent.kind === 'arc') {
    return ent.startPointId === pointId || ent.endPointId === pointId || ent.midPointId === pointId;
  }
  if (ent.kind === 'circle') return ent.centerPointId === pointId;
  return false;
}

export function resolveBoundaryPoint(
  state: BoundaryResolverState,
  posMm: Vec2Mm,
  cutterId: NodeId,
  existingPointId?: NodeId,
): NodeId {
  if (state.cleanUp === 'merge-nodes') {
    if (
      existingPointId &&
      !state.scheduledRemoveIds.has(existingPointId) &&
      state.sketch.entities[existingPointId]?.kind === 'point'
    ) {
      return existingPointId;
    }
    const mergedId = findExistingPointNear(state, posMm);
    if (mergedId) {
      if (!pointBelongsToEntity(state.sketch, mergedId, cutterId)) {
        const dup = state.addConstraints.some(
          (c) =>
            c.kind === 'coincident' &&
            c.entityIds.includes(mergedId) &&
            c.entityIds.includes(cutterId),
        );
        if (!dup) {
          state.addConstraints.push({
            id: state.nextId(),
            kind: 'coincident',
            entityIds: [mergedId, cutterId],
          });
        }
      }
      return mergedId;
    }
  }
  const newPtId = state.nextId();
  state.addEntities.push(makePointEntity(newPtId, posMm));
  state.addConstraints.push({
    id: state.nextId(),
    kind: 'coincident',
    entityIds: [newPtId, cutterId],
  });
  return newPtId;
}
