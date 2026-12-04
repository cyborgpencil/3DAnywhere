import {
  addSketchConstraintCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type SketchConstraint,
  type SketchNode,
  type SnapResult,
} from '@3da/core';

export type PointSnapConstraintInput = {
  readonly sketchId: NodeId;
  readonly sketch: SketchNode | null;
  readonly pointId: NodeId;
  readonly snap: SnapResult | null | undefined;
  readonly nextId: IdGenerator;
  readonly allowPointCoincident?: boolean | undefined;
};

export type SegmentSnapConstraintInput = {
  readonly sketchId: NodeId;
  readonly sketch: SketchNode | null;
  readonly lineId: NodeId;
  readonly endPointId: NodeId;
  readonly snap: SnapResult | null | undefined;
  readonly nextId: IdGenerator;
};

/** Builds auto-constraint commands when a placed point used a geometric snap. */
export function buildPointSnapAutoConstraints(input: PointSnapConstraintInput): readonly Command[] {
  const { sketchId, sketch, pointId, snap, nextId } = input;
  if (!snap || snap.kind === 'none' || snap.kind === 'grid') {
    return [];
  }
  const commands: Command[] = [];
  const push = (constraint: SketchConstraint): void => {
    commands.push(addSketchConstraintCommand(sketchId, constraint));
  };

  if (
    snap.kind === 'point' &&
    snap.targetId &&
    snap.targetId !== pointId &&
    input.allowPointCoincident
  ) {
    push({ id: nextId(), kind: 'coincident', entityIds: [pointId, snap.targetId] });
  } else if (snap.kind === 'midpoint' && snap.targetId) {
    const target = sketch?.entities[snap.targetId];
    if (target?.kind === 'line') {
      push({ id: nextId(), kind: 'midpoint', entityIds: [pointId, snap.targetId] });
    }
  } else if (snap.kind === 'on-curve' && snap.targetId) {
    const target = sketch?.entities[snap.targetId];
    if (target && (target.kind === 'line' || target.kind === 'circle' || target.kind === 'arc')) {
      push({ id: nextId(), kind: 'coincident', entityIds: [pointId, snap.targetId] });
    }
  } else if (snap.kind === 'center' && snap.targetId) {
    const target = sketch?.entities[snap.targetId];
    if (target?.kind === 'circle' && target.centerPointId !== pointId) {
      push({ id: nextId(), kind: 'coincident', entityIds: [pointId, target.centerPointId] });
    }
  } else if (
    snap.kind === 'alignment' &&
    snap.alignmentAxis &&
    !snap.alignmentFromRef &&
    snap.targetId &&
    snap.targetId !== pointId
  ) {
    push({ id: nextId(), kind: snap.alignmentAxis, entityIds: [pointId, snap.targetId] });
  }
  return commands;
}

/** Builds auto-constraint commands for a drawn line segment from its end snap (H/V align, perp, tangent, midpoint, on-curve). */
export function buildSegmentSnapAutoConstraints(
  input: SegmentSnapConstraintInput,
): readonly Command[] {
  const { sketchId, sketch, lineId, endPointId, snap, nextId } = input;
  if (!snap || snap.kind === 'none' || snap.kind === 'grid') {
    return [];
  }
  const commands: Command[] = [];
  const push = (constraint: SketchConstraint): void => {
    commands.push(addSketchConstraintCommand(sketchId, constraint));
  };

  if (snap.kind === 'alignment' && snap.alignmentAxis) {
    if (snap.alignmentFromRef) {
      push({ id: nextId(), kind: snap.alignmentAxis, entityIds: [lineId] });
    } else if (snap.targetId && snap.targetId !== endPointId) {
      push({ id: nextId(), kind: snap.alignmentAxis, entityIds: [endPointId, snap.targetId] });
    }
  } else if (snap.kind === 'perpendicular' && snap.targetId) {
    const target = sketch?.entities[snap.targetId];
    if (target?.kind === 'line') {
      push({ id: nextId(), kind: 'perpendicular', entityIds: [lineId, snap.targetId] });
    }
  } else if (snap.kind === 'tangent' && snap.targetId) {
    const target = sketch?.entities[snap.targetId];
    if (target && (target.kind === 'circle' || target.kind === 'arc')) {
      push({ id: nextId(), kind: 'tangent', entityIds: [lineId, snap.targetId] });
    }
  } else {
    return buildPointSnapAutoConstraints({
      sketchId,
      sketch,
      pointId: endPointId,
      snap,
      nextId,
      allowPointCoincident: false,
    });
  }
  return commands;
}

/** Angle tolerance (degrees) for auto horizontal / vertical / perpendicular / tangent while drawing. */
export const AUTO_CONSTRAINT_ANGLE_TOL_DEG = 1;

export type DrawnSegment = {
  readonly lineId: NodeId;
  readonly startMm: { readonly x: number; readonly y: number };
  readonly endMm: { readonly x: number; readonly y: number };
};

function angleDeg(seg: DrawnSegment): number | null {
  const dx = seg.endMm.x - seg.startMm.x;
  const dy = seg.endMm.y - seg.startMm.y;
  if (Math.hypot(dx, dy) < 1e-9) return null;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** Smallest difference between two line directions, ignoring orientation (0..90). */
function lineAngleDiff(a: number, b: number): number {
  let d = Math.abs(a - b) % 180;
  if (d > 90) d = 180 - d;
  return d;
}

/**
 * Auto constraints from the drawn geometry of a line chain (DESIGN.md §8, confirmed 2026-11-29):
 * horizontal / vertical when a segment is within the tolerance of an axis, otherwise perpendicular
 * when it meets the previous segment of the chain at a right angle. Skips kinds already added
 * for that line (for example by an alignment snap).
 */
export function buildGeometricLineAutoConstraints(input: {
  readonly sketchId: NodeId;
  readonly segments: readonly DrawnSegment[];
  readonly nextId: IdGenerator;
  readonly existing?: readonly SketchConstraint[] | undefined;
  readonly toleranceDeg?: number | undefined;
}): readonly Command[] {
  const tol = input.toleranceDeg ?? AUTO_CONSTRAINT_ANGLE_TOL_DEG;
  const has = (kind: SketchConstraint['kind'], ids: readonly NodeId[]): boolean =>
    (input.existing ?? []).some(
      (c) =>
        c.kind === kind &&
        c.entityIds.length === ids.length &&
        ids.every((id) => c.entityIds.includes(id)),
    );
  const commands: Command[] = [];
  let prev: { seg: DrawnSegment; angle: number } | null = null;
  for (const seg of input.segments) {
    const angle = angleDeg(seg);
    if (angle === null) {
      prev = null;
      continue;
    }
    const toH = lineAngleDiff(angle, 0);
    const toV = lineAngleDiff(angle, 90);
    if (toH <= tol) {
      if (!has('horizontal', [seg.lineId]))
        commands.push(
          addSketchConstraintCommand(input.sketchId, {
            id: input.nextId(),
            kind: 'horizontal',
            entityIds: [seg.lineId],
          }),
        );
    } else if (toV <= tol) {
      if (!has('vertical', [seg.lineId]))
        commands.push(
          addSketchConstraintCommand(input.sketchId, {
            id: input.nextId(),
            kind: 'vertical',
            entityIds: [seg.lineId],
          }),
        );
    } else if (prev !== null && Math.abs(lineAngleDiff(angle, prev.angle) - 90) <= tol) {
      if (!has('perpendicular', [prev.seg.lineId, seg.lineId]))
        commands.push(
          addSketchConstraintCommand(input.sketchId, {
            id: input.nextId(),
            kind: 'perpendicular',
            entityIds: [prev.seg.lineId, seg.lineId],
          }),
        );
    }
    prev = { seg, angle };
  }
  return commands;
}

/**
 * Auto tangent for an arc that starts or ends on a line end (DESIGN.md §8): added when the arc's
 * end direction is within the tolerance of the line's direction.
 */
export function buildArcTangentAutoConstraints(input: {
  readonly sketchId: NodeId;
  readonly arcId: NodeId;
  readonly sketch: SketchNode | null;
  readonly startPointId: NodeId | null;
  readonly endPointId: NodeId | null;
  readonly centerMm: { readonly x: number; readonly y: number };
  readonly nextId: IdGenerator;
  readonly toleranceDeg?: number | undefined;
}): readonly Command[] {
  const tol = input.toleranceDeg ?? 2;
  const sketch = input.sketch;
  if (!sketch) return [];
  const pointMm = (id: NodeId): { x: number; y: number } | null => {
    const p = sketch.entities[id];
    return p?.kind === 'point' ? { x: p.xMm, y: p.yMm } : null;
  };
  const commands: Command[] = [];
  const added = new Set<NodeId>();
  for (const ptId of [input.startPointId, input.endPointId]) {
    if (ptId === null) continue;
    const at = pointMm(ptId);
    if (!at) continue;
    // Arc tangent at this point is perpendicular to the radius.
    const radial = (Math.atan2(at.y - input.centerMm.y, at.x - input.centerMm.x) * 180) / Math.PI;
    for (const ent of Object.values(sketch.entities)) {
      if (ent.kind !== 'line' || ent.construction || ent.reference || added.has(ent.id)) continue;
      if (ent.startPointId !== ptId && ent.endPointId !== ptId) continue;
      const a = pointMm(ent.startPointId);
      const b = pointMm(ent.endPointId);
      if (!a || !b) continue;
      const lineAngle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      if (Math.abs(lineAngleDiff(lineAngle, radial) - 90) <= tol) {
        added.add(ent.id);
        commands.push(
          addSketchConstraintCommand(input.sketchId, {
            id: input.nextId(),
            kind: 'tangent',
            entityIds: [ent.id, input.arcId],
          }),
        );
      }
    }
  }
  return commands;
}
