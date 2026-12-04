import {
  addNodeCommand,
  createSketchCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
} from '@3da/core';
import type { SelectedFaceEvaluation } from './types';

export type CreatedFaceSketch = {
  readonly planeId: NodeId;
  readonly sketchId: NodeId;
  readonly planeNode: PlaneNode;
  readonly commands: readonly Command[];
};

/** Builds the hidden face-based PlaneNode + SketchNode commands in one undo batch. */
export function buildCreateSketchOnFaceCommands(
  doc: ProjectDocument,
  evaluation: Extract<SelectedFaceEvaluation, { readonly ok: true }>,
  nextId: IdGenerator,
): CreatedFaceSketch {
  const planeId = nextId();
  const sketchId = nextId();
  const planeNode: PlaneNode = {
    id: planeId,
    kind: 'plane',
    name: evaluation.label,
    parentId: doc.activeComponentId,
    visible: false,
    locked: false,
    originMm: evaluation.plane.originMm,
    normal: evaluation.plane.normal,
    xAxis: evaluation.plane.xAxis,
    source: {
      kind: 'face',
      featureId: evaluation.featureId,
      role: evaluation.role,
    },
  };
  return {
    planeId,
    sketchId,
    planeNode,
    commands: [
      addNodeCommand(planeNode),
      createSketchCommand({ id: sketchId, planeId, activate: true }),
    ],
  };
}
