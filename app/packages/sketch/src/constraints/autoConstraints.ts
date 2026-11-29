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
