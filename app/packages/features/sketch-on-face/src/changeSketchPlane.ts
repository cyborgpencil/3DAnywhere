import {
  addNodeCommand,
  getSketchNode,
  isFaceOutlineReference,
  setSketchPlaneCommand,
  syncSketchProjectionsCommand,
  syncSketchReferencesCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type SketchCircleEntity,
  type SketchEntity,
  type SketchLineEntity,
  type SketchNode,
  type SketchPointEntity,
} from '@3da/core';
import { buildApplySolveCommands, type SketchSolver } from '@3da/sketch';
import {
  extractFaceBoundarySegments,
  findFaceIdForPlane,
  type WorldBoundarySegment,
} from './outline';
import { buildCanonicalFaceOutline2D, matchReferenceEntitiesInPlace } from './outlineReferences';
import type { OrientedPlaneFrame } from './planeMath';
import { planProjectionSync, type ProjectBody } from './projectEdges';
import { resolveFacePlaneStatus, wouldSketchPlaneChangeCreateCycle } from './resolve';
import { applySyncToTrialSketch, hasNonReferenceConstraints } from './syncReferences';
import type { BuiltFaceResults, FacePlane, SelectedFaceEvaluation } from './types';

export type SketchPlaneChangeTarget =
  | { readonly kind: 'plane'; readonly planeId: NodeId }
  | {
      readonly kind: 'face';
      readonly evaluation: Extract<SelectedFaceEvaluation, { readonly ok: true }>;
      readonly worldSegments?: readonly WorldBoundarySegment[] | undefined;
    }
  | {
      readonly kind: 'view-plane';
      readonly frame: OrientedPlaneFrame;
    };

export type ChangeSketchPlanePlan =
  | {
      readonly ok: true;
      readonly commands: readonly Command[];
      readonly label: string;
      readonly targetPlaneId: NodeId;
    }
  | {
      readonly ok: false;
      readonly reason: 'cycle' | 'over-constrained' | 'invalid';
      readonly message: string;
      readonly blockerIds?: readonly NodeId[] | undefined;
      readonly trialSketch?: SketchNode | undefined;
    };

function applyProjectionSyncToTrial(
  sketch: SketchNode,
  syncPlan: ReturnType<typeof planProjectionSync>,
): SketchNode {
  if (!syncPlan || (syncPlan.moves.length === 0 && syncPlan.flags.length === 0)) return sketch;
  const entities: Record<NodeId, SketchEntity> = { ...sketch.entities };
  for (const mv of syncPlan.moves) {
    const pt = entities[mv.pointId];
    if (pt?.kind === 'point') {
      entities[mv.pointId] = { ...pt, xMm: mv.xMm, yMm: mv.yMm };
    }
  }
  for (const fl of syncPlan.flags) {
    const ent = entities[fl.entityId];
    if ((ent?.kind === 'point' || ent?.kind === 'line') && ent.projectedFrom) {
      entities[fl.entityId] = {
        ...ent,
        projectedFrom: { ...ent.projectedFrom, stale: fl.stale },
      };
    }
  }
  return { ...sketch, entities };
}

function buildTargetFacePlaneNode(
  doc: ProjectDocument,
  evaluation: Extract<SelectedFaceEvaluation, { readonly ok: true }>,
  planeId: NodeId,
): PlaneNode {
  return {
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
}

function hasAnyFaceOutlineRef(sketch: SketchNode): boolean {
  return Object.values(sketch.entities).some((e) => isFaceOutlineReference(e));
}

function collectBlockerIds(solved: ReturnType<SketchSolver['solve']>): readonly NodeId[] {
  if (solved.blockerIds && solved.blockerIds.length > 0) return solved.blockerIds;
  return solved.conflicts.map((c) => c.id);
}

type ResolvedTargetPlane =
  | {
      readonly ok: true;
      readonly targetPlaneId: NodeId;
      readonly targetPlaneFrame: FacePlane;
      readonly label: string;
      readonly newPlaneNode: PlaneNode | null;
      readonly worldSegs: readonly WorldBoundarySegment[];
    }
  | {
      readonly ok: false;
      readonly reason: 'cycle' | 'invalid';
      readonly message: string;
    };

function resolveViewPlaneTarget(
  doc: ProjectDocument,
  frame: OrientedPlaneFrame,
  nextId: IdGenerator,
): ResolvedTargetPlane {
  const targetPlaneId = nextId();
  const count =
    Object.values(doc.nodes).filter((n) => n.kind === 'plane' && n.source.kind === 'camera')
      .length + 1;
  const label = `View plane ${String(count)}`;
  const newPlaneNode: PlaneNode = {
    id: targetPlaneId,
    kind: 'plane',
    name: label,
    parentId: doc.activeComponentId,
    visible: false,
    locked: false,
    originMm: frame.origin,
    normal: frame.normal,
    xAxis: frame.xAxis,
    source: { kind: 'camera' },
  };
  return {
    ok: true,
    targetPlaneId,
    targetPlaneFrame: { originMm: frame.origin, normal: frame.normal, xAxis: frame.xAxis },
    label,
    newPlaneNode,
    worldSegs: [],
  };
}

function resolveExistingPlaneTarget(
  doc: ProjectDocument,
  sketch: SketchNode,
  planeId: NodeId,
  built: BuiltFaceResults | null,
  solids: readonly ProjectBody[],
): ResolvedTargetPlane {
  const plane = doc.nodes[planeId];
  if (plane?.kind !== 'plane') {
    return { ok: false, reason: 'invalid', message: 'Selected target plane does not exist.' };
  }
  let targetPlaneFrame: FacePlane = {
    originMm: plane.originMm,
    normal: plane.normal,
    xAxis: plane.xAxis,
  };
  let worldSegs: readonly WorldBoundarySegment[] = [];
  if (plane.source.kind === 'face') {
    const cycle = wouldSketchPlaneChangeCreateCycle(doc, sketch.id, plane.source.featureId);
    if (cycle.cycle) {
      return {
        ok: false,
        reason: 'cycle',
        message: `Cannot move ${sketch.name} onto ${plane.name}: ${cycle.featureName} depends on ${sketch.name}.`,
      };
    }
    const status = resolveFacePlaneStatus(doc, built, plane.source);
    if (status.ok) {
      targetPlaneFrame = status.plane;
      const found = findFaceIdForPlane(solids, plane.source.featureId, status.plane);
      worldSegs = found ? extractFaceBoundarySegments(found.solid, found.faceId) : [];
    }
  }
  return {
    ok: true,
    targetPlaneId: plane.id,
    targetPlaneFrame,
    label: plane.source.kind === 'base' ? plane.source.plane : plane.name,
    newPlaneNode: null,
    worldSegs,
  };
}

function resolveTargetPlaneAndOutline(
  doc: ProjectDocument,
  sketch: SketchNode,
  target: SketchPlaneChangeTarget,
  built: BuiltFaceResults | null,
  solids: readonly ProjectBody[],
  nextId: IdGenerator,
): ResolvedTargetPlane {
  if (target.kind === 'face') {
    const cycle = wouldSketchPlaneChangeCreateCycle(doc, sketch.id, target.evaluation.featureId);
    if (cycle.cycle) {
      return {
        ok: false,
        reason: 'cycle',
        message: `Cannot move ${sketch.name} onto ${target.evaluation.label}: ${cycle.featureName} depends on ${sketch.name}.`,
      };
    }
    const targetPlaneId = nextId();
    return {
      ok: true,
      targetPlaneId,
      targetPlaneFrame: target.evaluation.plane,
      label: target.evaluation.label,
      newPlaneNode: buildTargetFacePlaneNode(doc, target.evaluation, targetPlaneId),
      worldSegs: target.worldSegments ?? [],
    };
  }
  if (target.kind === 'view-plane') {
    return resolveViewPlaneTarget(doc, target.frame, nextId);
  }
  return resolveExistingPlaneTarget(doc, sketch, target.planeId, built, solids);
}

/**
 * Plans an atomic single-undo sketch plane change (`setSketchPlaneCommand`), rebuilding face
 * outline references and resyncing linked Project entities, refusing cycles and over-constraints.
 */
export function planChangeSketchPlane(input: {
  readonly doc: ProjectDocument;
  readonly sketchId: NodeId;
  readonly target: SketchPlaneChangeTarget;
  readonly built: BuiltFaceResults | null;
  readonly solids: readonly ProjectBody[];
  readonly nextId: IdGenerator;
  readonly solver?: SketchSolver | undefined;
}): ChangeSketchPlanePlan {
  const { doc, sketchId, target, built, solids, nextId, solver } = input;
  const sketch = getSketchNode(doc, sketchId);
  if (!sketch) {
    return { ok: false, reason: 'invalid', message: 'No active sketch to move.' };
  }
  const resolved = resolveTargetPlaneAndOutline(doc, sketch, target, built, solids, nextId);
  if (!resolved.ok) return resolved;

  let nextRefPoints: readonly SketchPointEntity[] = [];
  let nextRefLines: readonly SketchLineEntity[] = [];
  let nextRefCircles: readonly SketchCircleEntity[] = [];
  if (resolved.worldSegs.length > 0) {
    const outline = buildCanonicalFaceOutline2D(resolved.worldSegs, resolved.targetPlaneFrame);
    const matched = matchReferenceEntitiesInPlace(sketch, outline, nextId);
    nextRefPoints = matched.points;
    nextRefLines = matched.lines;
    nextRefCircles = matched.circles;
  }

  let trialSketch = applySyncToTrialSketch(sketch, nextRefPoints, nextRefLines, nextRefCircles);
  const projSync = planProjectionSync(trialSketch, solids, resolved.targetPlaneFrame);
  trialSketch = applyProjectionSyncToTrial(trialSketch, projSync);

  const commands: Command[] = [];
  if (resolved.newPlaneNode) commands.push(addNodeCommand(resolved.newPlaneNode));
  commands.push(setSketchPlaneCommand(sketch.id, resolved.targetPlaneId));
  if (
    nextRefPoints.length > 0 ||
    nextRefLines.length > 0 ||
    nextRefCircles.length > 0 ||
    hasAnyFaceOutlineRef(sketch)
  ) {
    commands.push(
      syncSketchReferencesCommand(sketch.id, nextRefPoints, nextRefLines, nextRefCircles),
    );
  }
  if (projSync && (projSync.moves.length > 0 || projSync.flags.length > 0)) {
    commands.push(syncSketchProjectionsCommand(sketch.id, projSync.moves, projSync.flags));
  }

  if (solver && hasNonReferenceConstraints(trialSketch)) {
    const solved = solver.solve(trialSketch);
    if (!solved.ok || solved.status === 'over-constrained') {
      return {
        ok: false,
        reason: 'over-constrained',
        message: 'Blocked: Constraints hold this node',
        blockerIds: collectBlockerIds(solved),
        trialSketch,
      };
    }
    commands.push(...buildApplySolveCommands(trialSketch, solved));
  }

  return { ok: true, commands, label: resolved.label, targetPlaneId: resolved.targetPlaneId };
}
