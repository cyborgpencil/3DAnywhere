import {
  addNodeCommand,
  addSketchEntityCommand,
  createSketchCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
} from '@3da/core';
import type { WorldBoundarySegment } from './outline';
import { buildCanonicalFaceOutline2D, matchReferenceEntitiesInPlace } from './outlineReferences';
import type { OrientedPlaneFrame } from './planeMath';
import type { SelectedFaceEvaluation } from './types';

export type CreatedFaceSketch = {
  readonly planeId: NodeId;
  readonly sketchId: NodeId;
  readonly planeNode: PlaneNode;
  readonly commands: readonly Command[];
};

/** Builds the hidden face-based PlaneNode + SketchNode + reference outline commands in one undo batch. */
export function buildCreateSketchOnFaceCommands(
  doc: ProjectDocument,
  evaluation: Extract<SelectedFaceEvaluation, { readonly ok: true }>,
  nextId: IdGenerator,
  worldSegments?: readonly WorldBoundarySegment[],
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
  const commands: Command[] = [
    addNodeCommand(planeNode),
    createSketchCommand({ id: sketchId, planeId, activate: true }),
  ];
  if (worldSegments && worldSegments.length > 0) {
    const outline = buildCanonicalFaceOutline2D(worldSegments, evaluation.plane);
    const matched = matchReferenceEntitiesInPlace(null, outline, nextId);
    for (const pt of matched.points) commands.push(addSketchEntityCommand(sketchId, pt));
    for (const ln of matched.lines) commands.push(addSketchEntityCommand(sketchId, ln));
    for (const cir of matched.circles) commands.push(addSketchEntityCommand(sketchId, cir));
  }
  return {
    planeId,
    sketchId,
    planeNode,
    commands,
  };
}

/** Builds a camera-facing View plane (`source.kind = 'camera'`) + active SketchNode. */
export function buildCreateSketchOnViewPlaneCommands(
  doc: ProjectDocument,
  frame: OrientedPlaneFrame,
  nextId: IdGenerator,
): CreatedFaceSketch {
  const planeId = nextId();
  const sketchId = nextId();
  const viewPlaneCount =
    Object.values(doc.nodes).filter((n) => n.kind === 'plane' && n.source.kind === 'camera')
      .length + 1;
  const planeNode: PlaneNode = {
    id: planeId,
    kind: 'plane',
    name: `View plane ${String(viewPlaneCount)}`,
    parentId: doc.activeComponentId,
    visible: false,
    locked: false,
    originMm: frame.origin,
    normal: frame.normal,
    xAxis: frame.xAxis,
    source: { kind: 'camera' },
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

/** Builds a free tangent/planar face plane (`source.kind = 'free'`) + active SketchNode. */
export function buildCreateSketchOnFreePlaneCommands(
  doc: ProjectDocument,
  frame: OrientedPlaneFrame,
  label: string,
  nextId: IdGenerator,
): CreatedFaceSketch {
  const planeId = nextId();
  const sketchId = nextId();
  const planeNode: PlaneNode = {
    id: planeId,
    kind: 'plane',
    name: label,
    parentId: doc.activeComponentId,
    visible: false,
    locked: false,
    originMm: frame.origin,
    normal: frame.normal,
    xAxis: frame.xAxis,
    source: { kind: 'free' },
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
