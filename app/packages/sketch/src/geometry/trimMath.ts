import {
  isReferenceEntity,
  type IdGenerator,
  type NodeId,
  type SketchArcEntity,
  type SketchCircleEntity,
  type SketchConstraint,
  type SketchDimension,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchTrimPatch,
  type Vec2Mm,
} from '@3da/core';
import {
  nearestPointOnArc,
  nearestPointOnCircle,
  nearestPointOnSegment,
} from '../snapping/intersections';
import { computeThreePointArc } from './arcMath';
import { distanceMm } from './primitives';
import { buildArcExtendCandidate, buildLineExtendCandidate } from './trimCurveExtend';
import {
  buildArcTrimCandidate,
  buildCircleTrimCandidate,
  buildLineTrimCandidate,
} from './trimCurveTrim';
import {
  collectCutters,
  getPointMm,
  type DragTrimPlan,
  type TrimCandidate,
  type TrimCleanUp,
  type TrimFindOptions,
  type TrimMode,
} from './trimShared';

export type { DragTrimPlan, TrimCandidate, TrimCleanUp, TrimFindOptions, TrimMode };

const DEFAULT_PICK_RADIUS_MM = 4;

function findClosestCurveTarget(
  sketch: SketchNode,
  pointMm: Vec2Mm,
  pickRadiusMm: number,
  preferredTargetId: NodeId | null | undefined,
): SketchLineEntity | SketchCircleEntity | SketchArcEntity | null {
  if (preferredTargetId) {
    const ent = sketch.entities[preferredTargetId];
    if (ent && (ent.kind === 'line' || ent.kind === 'circle' || ent.kind === 'arc')) {
      return isReferenceEntity(ent) ? null : ent;
    }
  }

  let best: SketchLineEntity | SketchCircleEntity | SketchArcEntity | null = null;
  let bestDist = pickRadiusMm;
  for (const ent of Object.values(sketch.entities)) {
    if (isReferenceEntity(ent)) continue;
    let d: number | null = null;
    if (ent.kind === 'line') {
      const a = getPointMm(sketch, ent.startPointId);
      const b = getPointMm(sketch, ent.endPointId);
      if (a && b) d = distanceMm(pointMm, nearestPointOnSegment(pointMm, a, b));
    } else if (ent.kind === 'circle') {
      const c = getPointMm(sketch, ent.centerPointId);
      if (c) d = distanceMm(pointMm, nearestPointOnCircle(pointMm, c, ent.diameterMm / 2));
    } else if (ent.kind === 'arc') {
      const s = getPointMm(sketch, ent.startPointId);
      const e = getPointMm(sketch, ent.endPointId);
      const m = getPointMm(sketch, ent.midPointId);
      if (s && e && m) {
        const near = nearestPointOnArc(pointMm, computeThreePointArc(s, e, m), s, e);
        if (near) d = distanceMm(pointMm, near);
      }
    }
    if (d !== null && d <= bestDist) {
      bestDist = d;
      best = ent as SketchLineEntity | SketchCircleEntity | SketchArcEntity;
    }
  }
  return best;
}

/** Finds the trim or extend candidate near `pointMm` (or `preferredTargetId`), skipping `reference` targets. */
export function findSketchTrimTarget(
  sketch: SketchNode | null,
  pointMm: Vec2Mm,
  options: TrimFindOptions,
  nextId: IdGenerator,
): TrimCandidate | null {
  if (!sketch) return null;
  const radius = options.pickRadiusMm ?? DEFAULT_PICK_RADIUS_MM;
  const target = findClosestCurveTarget(sketch, pointMm, radius, options.preferredTargetId);
  if (!target) return null;
  const cutters = collectCutters(sketch, target.id);

  if (options.mode === 'trim') {
    if (target.kind === 'line') {
      return buildLineTrimCandidate(sketch, target, pointMm, cutters, options.cleanUp, nextId);
    }
    if (target.kind === 'arc') {
      return buildArcTrimCandidate(sketch, target, pointMm, cutters, options.cleanUp, nextId);
    }
    return buildCircleTrimCandidate(sketch, target, pointMm, cutters, options.cleanUp, nextId);
  }
  if (target.kind === 'line') {
    return buildLineExtendCandidate(sketch, target, pointMm, cutters, options.cleanUp, nextId);
  }
  if (target.kind === 'arc') {
    return buildArcExtendCandidate(sketch, target, pointMm, cutters, options.cleanUp, nextId);
  }
  return null;
}

/** Purely applies a `SketchTrimPatch` to a cloned `SketchNode` for drag-across planning & tests. */
export function applyTrimPatchToSketch(sketch: SketchNode, patch: SketchTrimPatch): SketchNode {
  const entities: Record<NodeId, SketchEntity> = { ...sketch.entities };
  const constraints: Record<NodeId, SketchConstraint> = { ...sketch.constraints };
  const dimensions: Record<NodeId, SketchDimension> = { ...sketch.dimensions };

  for (const ent of patch.addEntities ?? []) entities[ent.id] = ent;
  for (const ptPatch of patch.updatePoints ?? []) {
    const existing = entities[ptPatch.id];
    if (existing?.kind === 'point') {
      entities[ptPatch.id] = { ...existing, xMm: ptPatch.xMm, yMm: ptPatch.yMm };
    }
  }
  for (const lp of patch.replaceLines ?? []) {
    const existing = entities[lp.id];
    if (existing?.kind === 'line') {
      entities[lp.id] = { ...existing, startPointId: lp.startPointId, endPointId: lp.endPointId };
    }
  }
  for (const ap of patch.replaceArcs ?? []) {
    const existing = entities[ap.id];
    if (existing?.kind === 'arc') {
      entities[ap.id] = {
        ...existing,
        startPointId: ap.startPointId,
        endPointId: ap.endPointId,
        midPointId: ap.midPointId,
      };
    }
  }
  for (const dimId of patch.removeDimensionIds ?? []) Reflect.deleteProperty(dimensions, dimId);
  for (const conId of patch.removeConstraintIds ?? []) Reflect.deleteProperty(constraints, conId);
  for (const entityId of patch.removeEntityIds ?? []) Reflect.deleteProperty(entities, entityId);
  for (const con of patch.addConstraints ?? []) constraints[con.id] = con;
  return { ...sketch, entities, constraints, dimensions };
}

function diffSketchesToTrimPatch(before: SketchNode, after: SketchNode): SketchTrimPatch {
  const addEntities: SketchEntity[] = [];
  const replaceLines: NonNullable<SketchTrimPatch['replaceLines']>[number][] = [];
  const replaceArcs: NonNullable<SketchTrimPatch['replaceArcs']>[number][] = [];
  for (const [id, ent] of Object.entries(after.entities)) {
    const orig = before.entities[id];
    if (!orig) {
      addEntities.push(ent);
    } else if (
      orig.kind === 'line' &&
      ent.kind === 'line' &&
      (orig.startPointId !== ent.startPointId || orig.endPointId !== ent.endPointId)
    ) {
      replaceLines.push({ id, startPointId: ent.startPointId, endPointId: ent.endPointId });
    } else if (
      orig.kind === 'arc' &&
      ent.kind === 'arc' &&
      (orig.startPointId !== ent.startPointId ||
        orig.endPointId !== ent.endPointId ||
        orig.midPointId !== ent.midPointId)
    ) {
      replaceArcs.push({
        id,
        startPointId: ent.startPointId,
        endPointId: ent.endPointId,
        midPointId: ent.midPointId,
      });
    }
  }
  return {
    addEntities,
    replaceLines,
    replaceArcs,
    removeEntityIds: Object.keys(before.entities).filter((id) => !after.entities[id]),
    addConstraints: Object.values(after.constraints).filter((c) => !before.constraints[c.id]),
    removeConstraintIds: Object.keys(before.constraints).filter((id) => !after.constraints[id]),
    removeDimensionIds: Object.keys(before.dimensions).filter((id) => !after.dimensions[id]),
  };
}

/** Computes one combined `SketchTrimPatch` representing a sequential `Drag across` pointer sweep. */
export function planSketchDragTrim(
  initialSketch: SketchNode | null,
  pointerSamplesMm: readonly Vec2Mm[],
  options: TrimFindOptions,
  nextId: IdGenerator,
): DragTrimPlan | null {
  if (!initialSketch || pointerSamplesMm.length === 0) return null;
  let working = initialSketch;
  let removedCount = 0;

  for (const sample of pointerSamplesMm) {
    const cand = findSketchTrimTarget(
      working,
      sample,
      { mode: options.mode, cleanUp: options.cleanUp, pickRadiusMm: options.pickRadiusMm },
      nextId,
    );
    if (!cand) continue;
    working = applyTrimPatchToSketch(working, cand.patch);
    removedCount += 1;
  }
  if (removedCount === 0) return null;
  return { patch: diffSketchesToTrimPatch(initialSketch, working), removedCount };
}
