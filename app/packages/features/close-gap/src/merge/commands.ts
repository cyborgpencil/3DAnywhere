import {
  deleteSketchConstraintCommand,
  mergeSketchPointsCommand,
  updateSketchCircleCommand,
  updateSketchDimensionCommand,
  updateSketchPointCommand,
  type Command,
  type NodeId,
  type SketchEntity,
  type SketchNode,
  type Vec2Mm,
} from '@3da/core';
import {
  buildApplySolveCommands,
  distanceMm,
  measureDimensionValue,
  roundCoordMm,
} from '@3da/sketch';
import type { SolvedDragResult } from './solvedDrag';

export type NodeEditCommandsResult = {
  readonly commands: readonly Command[];
  readonly unlockedDimensionIds: readonly NodeId[];
  readonly removedConstraintIds?: readonly NodeId[] | undefined;
};

const AXIS_TOL_DEG = 0.01;
const EPS_MM = 1e-4;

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

function applySolvedPositionsToCopy(
  sketch: SketchNode,
  solved: Pick<SolvedDragResult, 'positions' | 'circleDiameters'>,
  excludePointId?: NodeId,
): SketchNode {
  const nextEntities: Record<NodeId, SketchEntity> = { ...sketch.entities };
  for (const [id, ent] of Object.entries(sketch.entities)) {
    if (ent.kind === 'point' && id !== excludePointId) {
      const pos = solved.positions[id];
      if (pos) nextEntities[id] = { ...ent, xMm: pos.x, yMm: pos.y };
    } else if (ent.kind === 'circle') {
      const dia = solved.circleDiameters[id];
      if (dia !== undefined) nextEntities[id] = { ...ent, diameterMm: dia };
    }
  }
  return { ...sketch, entities: nextEntities };
}

/** Builds commands to commit solved positions and update non-driving dimensions without unlocking. */
export function buildMoveNodeCommands(
  sketch: SketchNode,
  solved: Pick<SolvedDragResult, 'positions' | 'circleDiameters'>,
): NodeEditCommandsResult {
  const commands = buildApplySolveCommands(sketch, {
    ok: true,
    positions: solved.positions,
    circleDiameters: solved.circleDiameters,
  });
  return { commands, unlockedDimensionIds: [] };
}

/** Builds commands to merge an open end into a partner open end without unlocking locked dims. */
export function buildMergeOpenEndsCommands(
  sketch: SketchNode,
  sourcePointId: NodeId,
  targetPointId: NodeId,
  solved?: Pick<SolvedDragResult, 'positions' | 'circleDiameters'>,
): NodeEditCommandsResult {
  const target = sketch.entities[targetPointId];
  if (target?.kind !== 'point') {
    throw new Error(`Target point "${targetPointId}" does not exist in sketch "${sketch.id}".`);
  }
  const commands: Command[] = [];
  const postMoveSketch = solved
    ? applySolvedPositionsToCopy(sketch, solved, sourcePointId)
    : sketch;
  const targetPos = solved?.positions[targetPointId] ?? { x: target.xMm, y: target.yMm };

  if (solved) {
    for (const ent of Object.values(sketch.entities)) {
      if (ent.kind === 'point' && ent.id !== sourcePointId) {
        const nextPos = solved.positions[ent.id];
        if (
          nextPos &&
          (Math.abs(nextPos.x - ent.xMm) > EPS_MM || Math.abs(nextPos.y - ent.yMm) > EPS_MM)
        ) {
          commands.push(updateSketchPointCommand(sketch.id, ent.id, nextPos.x, nextPos.y));
        }
      } else if (ent.kind === 'circle') {
        const nextDia = solved.circleDiameters[ent.id];
        if (nextDia !== undefined && Math.abs(nextDia - ent.diameterMm) > EPS_MM) {
          commands.push(updateSketchCircleCommand(sketch.id, ent.id, nextDia));
        }
      }
    }
  }

  const positionsWithMerge: Record<NodeId, Vec2Mm> = {
    ...(solved?.positions ?? {}),
    [sourcePointId]: targetPos,
    [targetPointId]: targetPos,
  };
  for (const dim of Object.values(postMoveSketch.dimensions)) {
    if (dim.locked && !dim.reference) continue;
    if (dim.entityIds.includes(sourcePointId) && dim.entityIds.includes(targetPointId)) continue;
    const measured = measureDimensionValue(
      postMoveSketch,
      dim,
      positionsWithMerge,
      solved?.circleDiameters,
    );
    if (measured !== null && Math.abs(roundCoordMm(measured) - dim.value) > EPS_MM) {
      commands.push(updateSketchDimensionCommand(sketch.id, dim.id, { value: measured }));
    }
  }

  const removedConstraintIds = findConstraintsBrokenByMove(
    postMoveSketch,
    sourcePointId,
    targetPos,
  );
  for (const id of removedConstraintIds) {
    commands.push(deleteSketchConstraintCommand(sketch.id, id));
  }
  commands.push(mergeSketchPointsCommand(sketch.id, sourcePointId, targetPointId));
  return { commands, unlockedDimensionIds: [], removedConstraintIds };
}
