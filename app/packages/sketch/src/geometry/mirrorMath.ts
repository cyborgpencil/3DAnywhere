import {
  isReferenceEntity,
  type IdGenerator,
  type NodeId,
  type PreviewArc,
  type PreviewCircle,
  type PreviewPoint,
  type PreviewSegment,
  type SketchArcEntity,
  type SketchCircleEntity,
  type SketchConstraint,
  type SketchEllipseEntity,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
  type SketchSplineEntity,
  type Vec2Mm,
} from '@3da/core';
import { computeThreePointArc } from './arcMath';
import { normalizeAngleDeg, sampleEllipsePoints } from './ellipseMath';
import { distanceMm, roundCoordMm } from './primitives';

export type MirrorAxis =
  | {
      readonly kind: 'line';
      readonly lineId: NodeId;
      readonly startMm: Vec2Mm;
      readonly endMm: Vec2Mm;
    }
  | { readonly kind: 'x' }
  | { readonly kind: 'y' };

export type MirrorPlanOptions = {
  readonly keepOriginal: boolean;
  readonly keepSymmetric: boolean;
  readonly construction: boolean;
};

export type SketchMirrorPlan = {
  readonly mirroredSourceIds: readonly NodeId[];
  readonly addEntities: readonly SketchEntity[];
  readonly addConstraints: readonly SketchConstraint[];
  readonly removeEntityIds: readonly NodeId[];
  readonly removeConstraintIds: readonly NodeId[];
  readonly removeDimensionIds: readonly NodeId[];
  readonly previewPoints: readonly PreviewPoint[];
  readonly previewSegments: readonly PreviewSegment[];
  readonly previewCircles: readonly PreviewCircle[];
  readonly previewArcs: readonly PreviewArc[];
};

const ON_AXIS_TOL_MM = 1e-4;

/** Reflects a 2D point across the infinite line passing through `startMm` and `endMm`. */
export function mirrorPointAcrossLine(pointMm: Vec2Mm, startMm: Vec2Mm, endMm: Vec2Mm): Vec2Mm {
  const dx = endMm.x - startMm.x;
  const dy = endMm.y - startMm.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return { x: roundCoordMm(pointMm.x), y: roundCoordMm(pointMm.y) };
  }
  const t = ((pointMm.x - startMm.x) * dx + (pointMm.y - startMm.y) * dy) / lenSq;
  const footX = startMm.x + t * dx;
  const footY = startMm.y + t * dy;
  return {
    x: roundCoordMm(2 * footX - pointMm.x),
    y: roundCoordMm(2 * footY - pointMm.y),
  };
}

/** Reflects a 2D point across a line or coordinate axis (`x` or `y`). */
export function mirrorPointAcrossAxis(pointMm: Vec2Mm, axis: MirrorAxis): Vec2Mm {
  if (axis.kind === 'x') {
    return { x: roundCoordMm(pointMm.x), y: roundCoordMm(-pointMm.y) };
  }
  if (axis.kind === 'y') {
    return { x: roundCoordMm(-pointMm.x), y: roundCoordMm(pointMm.y) };
  }
  return mirrorPointAcrossLine(pointMm, axis.startMm, axis.endMm);
}

/** True when `pointMm` lies within `tolMm` of the mirror axis. */
export function isPointOnMirrorAxis(
  pointMm: Vec2Mm,
  axis: MirrorAxis,
  tolMm = ON_AXIS_TOL_MM,
): boolean {
  return distanceMm(pointMm, mirrorPointAcrossAxis(pointMm, axis)) <= tolMm;
}

/** Resolves a `MirrorAxis` from a sketch and optional line ID (`null` requires X or Y axis). */
export function resolveSketchMirrorAxis(
  sketch: SketchNode | null,
  axisKind: 'line' | 'x' | 'y',
  mirrorLineId: NodeId | null,
): MirrorAxis | null {
  if (axisKind === 'x') return { kind: 'x' };
  if (axisKind === 'y') return { kind: 'y' };
  if (!sketch || !mirrorLineId) return null;
  const line = sketch.entities[mirrorLineId];
  if (line?.kind !== 'line') return null;
  const start = sketch.entities[line.startPointId];
  const end = sketch.entities[line.endPointId];
  if (start?.kind !== 'point' || end?.kind !== 'point') return null;
  const startMm = { x: start.xMm, y: start.yMm };
  const endMm = { x: end.xMm, y: end.yMm };
  return distanceMm(startMm, endMm) > 1e-6
    ? { kind: 'line', lineId: line.id, startMm, endMm }
    : null;
}

function collectReferencedPointIds(entity: SketchEntity): readonly NodeId[] {
  if (entity.kind === 'point') return [entity.id];
  if (entity.kind === 'line') return [entity.startPointId, entity.endPointId];
  if (entity.kind === 'circle' || entity.kind === 'ellipse') return [entity.centerPointId];
  if (entity.kind === 'arc') return [entity.startPointId, entity.endPointId, entity.midPointId];
  return entity.controlPointIds;
}

type MirrorBuilder = {
  readonly sketch: SketchNode;
  readonly axis: MirrorAxis;
  readonly options: MirrorPlanOptions;
  readonly nextId: IdGenerator;
  readonly pointMap: Map<NodeId, NodeId>;
  readonly reusedPointIds: Set<NodeId>;
  readonly pointPos: Map<NodeId, Vec2Mm>;
  readonly addEntities: SketchEntity[];
  readonly addConstraints: SketchConstraint[];
  readonly previewPoints: PreviewPoint[];
  readonly previewSegments: PreviewSegment[];
  readonly previewCircles: PreviewCircle[];
  readonly previewArcs: PreviewArc[];
};

function ensureMirroredPoint(b: MirrorBuilder, sourcePointId: NodeId): NodeId | null {
  const cached = b.pointMap.get(sourcePointId);
  if (cached) return cached;
  const source = b.sketch.entities[sourcePointId];
  if (source?.kind !== 'point') return null;
  const srcPos = { x: source.xMm, y: source.yMm };
  if (isPointOnMirrorAxis(srcPos, b.axis)) {
    b.pointMap.set(sourcePointId, sourcePointId);
    b.reusedPointIds.add(sourcePointId);
    b.pointPos.set(sourcePointId, srcPos);
    return sourcePointId;
  }
  const mirroredPos = mirrorPointAcrossAxis(srcPos, b.axis);
  const newId = b.nextId();
  const pt: SketchPointEntity = {
    id: newId,
    kind: 'point',
    xMm: mirroredPos.x,
    yMm: mirroredPos.y,
    construction: b.options.construction,
    ...(source.layerId !== undefined ? { layerId: source.layerId } : {}),
  };
  b.addEntities.push(pt);
  b.pointMap.set(sourcePointId, newId);
  b.pointPos.set(newId, mirroredPos);
  b.previewPoints.push({ id: newId, positionMm: mirroredPos, style: 'snap' });
  if (b.options.keepOriginal && b.options.keepSymmetric && b.axis.kind === 'line') {
    b.addConstraints.push({
      id: b.nextId(),
      kind: 'symmetric',
      entityIds: [sourcePointId, newId, b.axis.lineId],
    });
  }
  return newId;
}

function mirrorLineEntity(b: MirrorBuilder, entity: SketchLineEntity): void {
  const startId = ensureMirroredPoint(b, entity.startPointId);
  const endId = ensureMirroredPoint(b, entity.endPointId);
  if (!startId || !endId) return;
  b.addEntities.push({
    id: b.nextId(),
    kind: 'line',
    startPointId: startId,
    endPointId: endId,
    construction: b.options.construction,
    ...(entity.layerId !== undefined ? { layerId: entity.layerId } : {}),
  });
  const startMm = b.pointPos.get(startId);
  const endMm = b.pointPos.get(endId);
  if (startMm && endMm) {
    b.previewSegments.push({ startMm, endMm, dashed: true, construction: b.options.construction });
  }
}

function mirrorCircleEntity(b: MirrorBuilder, entity: SketchCircleEntity): void {
  const centerId = ensureMirroredPoint(b, entity.centerPointId);
  if (!centerId) return;
  const copyId = b.nextId();
  b.addEntities.push({
    id: copyId,
    kind: 'circle',
    centerPointId: centerId,
    diameterMm: entity.diameterMm,
    construction: b.options.construction,
    ...(entity.layerId !== undefined ? { layerId: entity.layerId } : {}),
  });
  if (b.options.keepOriginal && b.options.keepSymmetric && b.axis.kind === 'line') {
    b.addConstraints.push({
      id: b.nextId(),
      kind: 'equal',
      entityIds: [entity.id, copyId],
    });
  }
  const centerMm = b.pointPos.get(centerId);
  if (centerMm) {
    b.previewCircles.push({
      centerMm,
      diameterMm: entity.diameterMm,
      dashed: true,
      construction: b.options.construction,
    });
  }
}

function mirrorArcEntity(b: MirrorBuilder, entity: SketchArcEntity): void {
  const startId = ensureMirroredPoint(b, entity.startPointId);
  const endId = ensureMirroredPoint(b, entity.endPointId);
  const midId = ensureMirroredPoint(b, entity.midPointId);
  if (!startId || !endId || !midId) return;
  b.addEntities.push({
    id: b.nextId(),
    kind: 'arc',
    startPointId: startId,
    endPointId: endId,
    midPointId: midId,
    construction: b.options.construction,
    ...(entity.layerId !== undefined ? { layerId: entity.layerId } : {}),
  });
  const startMm = b.pointPos.get(startId);
  const endMm = b.pointPos.get(endId);
  const midMm = b.pointPos.get(midId);
  if (!startMm || !endMm || !midMm) return;
  const geom = computeThreePointArc(startMm, endMm, midMm);
  if (!geom.isCollinear) {
    b.previewArcs.push({
      startMm,
      endMm,
      midMm,
      centerMm: geom.centerMm,
      radiusMm: geom.radiusMm,
      sweepDeg: geom.sweepDeg,
      dashed: true,
      construction: b.options.construction,
    });
  }
}

function mirrorSplineEntity(b: MirrorBuilder, entity: SketchSplineEntity): void {
  const mirroredControlIds: NodeId[] = [];
  for (const ptId of entity.controlPointIds) {
    const copyPtId = ensureMirroredPoint(b, ptId);
    if (!copyPtId) return;
    mirroredControlIds.push(copyPtId);
  }
  b.addEntities.push({
    id: b.nextId(),
    kind: 'spline',
    controlPointIds: mirroredControlIds,
    construction: b.options.construction,
    ...(entity.curveMode !== undefined ? { curveMode: entity.curveMode } : {}),
    ...(entity.layerId !== undefined ? { layerId: entity.layerId } : {}),
  });
  for (let i = 1; i < mirroredControlIds.length; i += 1) {
    const a = b.pointPos.get(mirroredControlIds[i - 1] ?? '');
    const c = b.pointPos.get(mirroredControlIds[i] ?? '');
    if (a && c) {
      b.previewSegments.push({
        startMm: a,
        endMm: c,
        dashed: true,
        construction: b.options.construction,
      });
    }
  }
}

function mirroredAxisAngleDeg(axis: MirrorAxis, angleDeg: number): number {
  if (axis.kind === 'x') return normalizeAngleDeg(-angleDeg);
  if (axis.kind === 'y') return normalizeAngleDeg(180 - angleDeg);
  const axisDeg =
    (Math.atan2(axis.endMm.y - axis.startMm.y, axis.endMm.x - axis.startMm.x) * 180) / Math.PI;
  return normalizeAngleDeg(2 * axisDeg - angleDeg);
}

function mirrorEllipseEntity(b: MirrorBuilder, entity: SketchEllipseEntity): void {
  const centerId = ensureMirroredPoint(b, entity.centerPointId);
  if (!centerId) return;
  const angleDeg = mirroredAxisAngleDeg(b.axis, entity.angleDeg);
  b.addEntities.push({
    id: b.nextId(),
    kind: 'ellipse',
    centerPointId: centerId,
    majorRadiusMm: entity.majorRadiusMm,
    minorRadiusMm: entity.minorRadiusMm,
    angleDeg,
    construction: b.options.construction,
    ...(entity.layerId !== undefined ? { layerId: entity.layerId } : {}),
  });
  const centerMm = b.pointPos.get(centerId);
  if (!centerMm) return;
  const pts = sampleEllipsePoints(
    centerMm,
    entity.majorRadiusMm,
    entity.minorRadiusMm,
    angleDeg,
    36,
  );
  for (let i = 1; i < pts.length; i += 1) {
    const startMm = pts[i - 1];
    const endMm = pts[i];
    if (startMm && endMm) {
      b.previewSegments.push({
        startMm,
        endMm,
        dashed: true,
        construction: b.options.construction,
      });
    }
  }
}

function computeCleanupIds(
  sketch: SketchNode,
  mirroredSourceIds: readonly NodeId[],
  reusedPointIds: ReadonlySet<NodeId>,
): {
  readonly removeEntityIds: readonly NodeId[];
  readonly removeConstraintIds: readonly NodeId[];
  readonly removeDimensionIds: readonly NodeId[];
} {
  const sourceCurveSet = new Set<NodeId>();
  const candidatePoints = new Set<NodeId>();
  for (const id of mirroredSourceIds) {
    const ent = sketch.entities[id];
    if (!ent) continue;
    if (ent.kind === 'point') {
      if (!reusedPointIds.has(id)) candidatePoints.add(id);
    } else {
      sourceCurveSet.add(id);
      for (const ptId of collectReferencedPointIds(ent)) {
        if (!reusedPointIds.has(ptId)) candidatePoints.add(ptId);
      }
    }
  }

  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point' || sourceCurveSet.has(ent.id)) continue;
    for (const ptId of collectReferencedPointIds(ent)) {
      candidatePoints.delete(ptId);
    }
  }

  const removeEntityIds = [...sourceCurveSet, ...candidatePoints];
  const removeSet = new Set<NodeId>(removeEntityIds);
  const removeConstraintIds = Object.values(sketch.constraints)
    .filter((c) => c.entityIds.some((id) => removeSet.has(id)))
    .map((c) => c.id);
  const removeDimensionIds = Object.values(sketch.dimensions)
    .filter((d) => d.entityIds.some((id) => removeSet.has(id)))
    .map((d) => d.id);
  return { removeEntityIds, removeConstraintIds, removeDimensionIds };
}

/**
 * Computes entities, symmetric/equal constraints, cleanup removals, and dashed preview primitives
 * for mirroring selected sketch entities across a line or axis. Reference entities are excluded.
 */
export function planSketchMirror(
  sketch: SketchNode,
  selectedEntityIds: readonly NodeId[],
  axis: MirrorAxis,
  options: MirrorPlanOptions,
  nextId: IdGenerator,
): SketchMirrorPlan {
  const axisLineId = axis.kind === 'line' ? axis.lineId : null;
  const mirroredSourceIds: NodeId[] = [];
  const seen = new Set<NodeId>();
  for (const id of selectedEntityIds) {
    if (seen.has(id) || id === axisLineId) continue;
    const entity = sketch.entities[id];
    if (!entity || isReferenceEntity(entity)) continue;
    seen.add(id);
    mirroredSourceIds.push(id);
  }

  const b: MirrorBuilder = {
    sketch,
    axis,
    options,
    nextId,
    pointMap: new Map(),
    reusedPointIds: new Set(),
    pointPos: new Map(),
    addEntities: [],
    addConstraints: [],
    previewPoints: [],
    previewSegments: [],
    previewCircles: [],
    previewArcs: [],
  };

  for (const id of mirroredSourceIds) {
    const entity = sketch.entities[id];
    if (!entity) continue;
    if (entity.kind === 'point') {
      ensureMirroredPoint(b, entity.id);
    } else if (entity.kind === 'line') {
      mirrorLineEntity(b, entity);
    } else if (entity.kind === 'circle') {
      mirrorCircleEntity(b, entity);
    } else if (entity.kind === 'arc') {
      mirrorArcEntity(b, entity);
    } else if (entity.kind === 'ellipse') {
      mirrorEllipseEntity(b, entity);
    } else {
      mirrorSplineEntity(b, entity);
    }
  }

  const cleanup = options.keepOriginal
    ? { removeEntityIds: [], removeConstraintIds: [], removeDimensionIds: [] }
    : computeCleanupIds(sketch, mirroredSourceIds, b.reusedPointIds);

  return {
    mirroredSourceIds,
    addEntities: b.addEntities,
    addConstraints: b.addConstraints,
    ...cleanup,
    previewPoints: b.previewPoints,
    previewSegments: b.previewSegments,
    previewCircles: b.previewCircles,
    previewArcs: b.previewArcs,
  };
}
