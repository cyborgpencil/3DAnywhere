import {
  addSketchConstraintCommand,
  addSketchDimensionCommand,
  updateSketchPointCommand,
  type Command,
  type NodeId,
} from '@3da/core';
import type { SketchAlignSuccess } from './sketchAlignPlan';

export type SketchAlignIdSet = {
  readonly constraintId: NodeId;
  readonly constraintId2: NodeId;
  readonly dimensionId: NodeId;
};

function pushRecord(
  sketchId: NodeId,
  plan: SketchAlignSuccess,
  ids: SketchAlignIdSet,
  commands: Command[],
): void {
  const record = plan.record;
  if (record.kind === 'tangent' || record.kind === 'coincident') {
    commands.push(
      addSketchConstraintCommand(sketchId, {
        id: ids.constraintId,
        kind: record.kind,
        entityIds: record.entityIds,
      }),
    );
    return;
  }
  if (record.kind === 'coincident-pair') {
    commands.push(
      addSketchConstraintCommand(sketchId, {
        id: ids.constraintId,
        kind: 'coincident',
        entityIds: record.pairs[0],
      }),
    );
    commands.push(
      addSketchConstraintCommand(sketchId, {
        id: ids.constraintId2,
        kind: 'coincident',
        entityIds: record.pairs[1],
      }),
    );
    return;
  }
  if (record.kind === 'distance') {
    commands.push(
      addSketchDimensionCommand(sketchId, {
        id: ids.dimensionId,
        kind: 'distance',
        entityIds: record.entityIds,
        value: record.value,
        locked: true,
        reference: false,
        labelOffsetMm: { x: 8, y: 8 },
      }),
    );
  }
}

/** One undo step: move the sketch points, then record tangent, coincident, or distance. */
export function buildSketchAlignCommands(
  sketchId: NodeId,
  plan: SketchAlignSuccess,
  ids: SketchAlignIdSet,
): readonly Command[] {
  const commands: Command[] = plan.pointMoves.map((move) =>
    updateSketchPointCommand(sketchId, move.id, move.x, move.y, move.z),
  );
  pushRecord(sketchId, plan, ids, commands);
  return commands;
}
