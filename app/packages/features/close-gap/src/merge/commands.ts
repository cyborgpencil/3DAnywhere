import {
  deleteSketchConstraintCommand,
  mergeSketchPointsCommand,
  updateSketchDimensionCommand,
  updateSketchPointCommand,
  type Command,
  type NodeId,
  type SketchDimension,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  collectIncidentDimensionsForPoint,
  computeLineMetrics,
  distanceMm,
  roundCoordMm,
} from '@3da/sketch';

export type NodeEditCommandsResult = {
  readonly commands: readonly Command[];
  readonly unlockedDimensionIds: readonly NodeId[];
  readonly removedConstraintIds?: readonly NodeId[] | undefined;
};

const AXIS_TOL_DEG = 0.01;

function lineDirDeg(
  sketch: SketchNode,
  lineId: NodeId,
  movingPointId: NodeId,
  nextPosMm: Vec2Mm,
): number | null {
  const ent = sketch.entities[lineId];
  if (ent?.kind !== 'line') return null;
  const a = resolvePointPos(sketch.entities, ent.startPointId, movingPointId, nextPosMm);
  const b = resolvePointPos(sketch.entities, ent.endPointId, movingPointId, nextPosMm);
  if (!a || !b || distanceMm(a, b) < 1e-9) return null;
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function offBy(angleDeg: number, targetDeg: number): number {
  let d = Math.abs(angleDeg - targetDeg) % 180;
  if (d > 90) d = 180 - d;
  return d;
}

/**
 * Closing a gap is an explicit fix, so H / V / parallel / perpendicular constraints that the
 * merge makes impossible on the lines it moves are removed (and stay removed: auto constraints
 * are only added while drawing; DESIGN.md §8).
 */
export function findConstraintsBrokenByMove(
  sketch: SketchNode,
  movingPointId: NodeId,
  nextPosMm: Vec2Mm,
): readonly NodeId[] {
  const touches = (lineId: NodeId): boolean => {
    const ent = sketch.entities[lineId];
    return (
      ent?.kind === 'line' &&
      (ent.startPointId === movingPointId || ent.endPointId === movingPointId)
    );
  };
  const broken: NodeId[] = [];
  for (const con of Object.values(sketch.constraints)) {
    if (!con.entityIds.some(touches)) continue;
    const dirs = con.entityIds.map((id) => lineDirDeg(sketch, id, movingPointId, nextPosMm));
    const [d0, d1] = dirs;
    if (d0 === null || d0 === undefined) continue;
    const bad =
      (con.kind === 'horizontal' && offBy(d0, 0) > AXIS_TOL_DEG) ||
      (con.kind === 'vertical' && offBy(d0, 90) > AXIS_TOL_DEG) ||
      (con.kind === 'parallel' && d1 != null && offBy(d0, d1) > AXIS_TOL_DEG) ||
      (con.kind === 'perpendicular' && d1 != null && Math.abs(offBy(d0, d1) - 90) > AXIS_TOL_DEG);
    if (bad) broken.push(con.id);
  }
  return broken;
}

function resolvePointPos(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  id: NodeId,
  movingPointId: NodeId,
  nextPosMm: Vec2Mm,
): Vec2Mm | null {
  if (id === movingPointId) {
    return nextPosMm;
  }
  const ent = entities[id];
  return ent?.kind === 'point' ? { x: ent.xMm, y: ent.yMm } : null;
}

function computeUpdatedDimensionValue(
  sketch: SketchNode,
  dim: SketchDimension,
  movingPointId: NodeId,
  nextPosMm: Vec2Mm,
): number | undefined {
  if (dim.kind === 'distance-x') {
    return roundCoordMm(nextPosMm.x);
  }
  if (dim.kind === 'distance-y') {
    return roundCoordMm(nextPosMm.y);
  }
  if (dim.kind === 'distance' && dim.entityIds.length >= 2) {
    const aId = dim.entityIds[0];
    const bId = dim.entityIds[1];
    if (!aId || !bId) {
      return undefined;
    }
    const a = resolvePointPos(sketch.entities, aId, movingPointId, nextPosMm);
    const b = resolvePointPos(sketch.entities, bId, movingPointId, nextPosMm);
    return a && b ? roundCoordMm(distanceMm(a, b)) : undefined;
  }
  if ((dim.kind === 'length' || dim.kind === 'angle') && dim.entityIds[0]) {
    const ent = sketch.entities[dim.entityIds[0]];
    if (ent?.kind !== 'line') {
      return undefined;
    }
    const a = resolvePointPos(sketch.entities, ent.startPointId, movingPointId, nextPosMm);
    const b = resolvePointPos(sketch.entities, ent.endPointId, movingPointId, nextPosMm);
    if (!a || !b) {
      return undefined;
    }
    return dim.kind === 'length'
      ? roundCoordMm(distanceMm(a, b))
      : roundCoordMm(computeLineMetrics(a, b).angleDeg);
  }
  return undefined;
}

function buildIncidentDimensionUpdates(
  sketch: SketchNode,
  pointId: NodeId,
  nextPosMm: Vec2Mm,
  excludeOtherPointId?: NodeId,
): { readonly commands: Command[]; readonly unlockedDimensionIds: NodeId[] } {
  const commands: Command[] = [];
  const unlockedDimensionIds: NodeId[] = [];
  const incidentDims = collectIncidentDimensionsForPoint(sketch, pointId);

  for (const dim of incidentDims) {
    if (
      excludeOtherPointId &&
      dim.entityIds.includes(pointId) &&
      dim.entityIds.includes(excludeOtherPointId)
    ) {
      continue;
    }
    const nextValue = computeUpdatedDimensionValue(sketch, dim, pointId, nextPosMm);
    if (dim.locked) {
      unlockedDimensionIds.push(dim.id);
      commands.push(
        updateSketchDimensionCommand(sketch.id, dim.id, {
          locked: false,
          ...(nextValue !== undefined ? { value: nextValue } : {}),
        }),
      );
    } else if (nextValue !== undefined && nextValue !== dim.value) {
      commands.push(updateSketchDimensionCommand(sketch.id, dim.id, { value: nextValue }));
    }
  }
  return { commands, unlockedDimensionIds };
}

/** Builds commands to move a node and unlock/update any incident dimensions. */
export function buildMoveNodeCommands(
  sketch: SketchNode,
  pointId: NodeId,
  nextPosMm: Vec2Mm,
): NodeEditCommandsResult {
  const { commands, unlockedDimensionIds } = buildIncidentDimensionUpdates(
    sketch,
    pointId,
    nextPosMm,
  );
  commands.push(updateSketchPointCommand(sketch.id, pointId, nextPosMm.x, nextPosMm.y));
  return { commands, unlockedDimensionIds };
}

/** Builds commands to merge an open end into a partner open end, unlocking incident dimensions. */
export function buildMergeOpenEndsCommands(
  sketch: SketchNode,
  sourcePointId: NodeId,
  targetPointId: NodeId,
): NodeEditCommandsResult {
  const target = sketch.entities[targetPointId];
  if (target?.kind !== 'point') {
    throw new Error(`Target point "${targetPointId}" does not exist in sketch "${sketch.id}".`);
  }
  const targetPos = { x: target.xMm, y: target.yMm };
  const { commands, unlockedDimensionIds } = buildIncidentDimensionUpdates(
    sketch,
    sourcePointId,
    targetPos,
    targetPointId,
  );
  const removedConstraintIds = findConstraintsBrokenByMove(sketch, sourcePointId, targetPos);
  for (const id of removedConstraintIds) {
    commands.push(deleteSketchConstraintCommand(sketch.id, id));
  }
  commands.push(mergeSketchPointsCommand(sketch.id, sourcePointId, targetPointId));
  return { commands, unlockedDimensionIds, removedConstraintIds };
}
