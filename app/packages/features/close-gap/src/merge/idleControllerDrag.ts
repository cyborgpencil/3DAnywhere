import {
  getSketchNode,
  type DocumentStore,
  type NodeId,
  type Point2D,
  type SketchNode,
  type SnapQueryOptions,
  type SnapResult,
  type ToolEvent,
  type Vec2Mm,
} from '@3da/core';
import { detectSketchProfiles, findPartnerOpenEnds, type SketchSolver } from '@3da/sketch';
import { type PendingBlockedMove } from './blockedFix';
import { buildMergeOpenEndsCommands, buildMoveNodeCommands } from './commands';
import { evaluateIdleDrag, type EvaluatedIdleDrag, type SolvedDragResult } from './solvedDrag';

export type IdleNodeDragState = {
  readonly pointId: NodeId;
  readonly currentMm: Vec2Mm;
  readonly targetMm: Vec2Mm;
  readonly solvedPositions: Readonly<Record<NodeId, Vec2Mm>>;
  readonly solvedCircleDiameters?: Readonly<Record<NodeId, number>> | undefined;
  readonly snap: SnapResult;
  readonly blocked: boolean;
  readonly blockerIds: readonly NodeId[];
};

export type IdleNodeOutcome = {
  readonly kind: 'moved' | 'merged';
  readonly closedShape: boolean;
  readonly blocked: boolean;
  readonly blockerIds: readonly NodeId[];
  readonly reachedMm: Vec2Mm;
  readonly targetMm: Vec2Mm;
  readonly unlockedDimensionIds: readonly NodeId[];
  readonly toast: string;
};

export type IdleNodeSnapshot = {
  readonly selectedPointId: NodeId | null;
  readonly hoveredPointId: NodeId | null;
  readonly hoveredProfileId: string | null;
  readonly dragState: IdleNodeDragState | null;
  readonly lastOutcome: IdleNodeOutcome | null;
  readonly pendingBlockedFix: PendingBlockedMove | null;
};

export type DragToolEvent = Extract<
  ToolEvent,
  { readonly kind: 'dragStart' | 'dragMove' | 'dragEnd' }
>;

export function activeSketchFromStore(store: DocumentStore): SketchNode | null {
  const doc = store.getDocument();
  if (doc.activeSketchId === null) {
    return null;
  }
  return getSketchNode(doc, doc.activeSketchId) ?? null;
}

export function buildIdleSnap(
  sketch: SketchNode,
  pointId: NodeId,
  targetMm: Vec2Mm,
  snapFn: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult,
): SnapResult {
  const partners = findPartnerOpenEnds(sketch, pointId);
  const closingTargetIds = partners.length > 0 ? new Set(partners) : undefined;
  return snapFn(targetMm, {
    excludeEntityIds: [pointId],
    closingTargetIds,
    closingBadge: closingTargetIds ? 'Snap · node · closes' : undefined,
  });
}

export function solvedToDragState(
  solved: SolvedDragResult,
  pointId: NodeId,
  snap: SnapResult,
): IdleNodeDragState {
  return {
    pointId,
    currentMm: solved.reachedMm,
    targetMm: solved.targetMm,
    solvedPositions: solved.positions,
    solvedCircleDiameters: solved.circleDiameters,
    snap,
    blocked: solved.blocked,
    blockerIds: solved.blockerIds,
  };
}

/** Seeds initial drag state directly from sketch entities without blocking the main thread. */
export function createInitialDragState(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
): IdleNodeDragState {
  const solvedPositions: Record<NodeId, Vec2Mm> = {};
  const solvedCircleDiameters: Record<NodeId, number> = {};
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point') {
      solvedPositions[ent.id] = { x: ent.xMm, y: ent.yMm };
    } else if (ent.kind === 'circle') {
      solvedCircleDiameters[ent.id] = ent.diameterMm;
    }
  }
  return {
    pointId,
    currentMm: solvedPositions[pointId] ?? snap.positionMm,
    targetMm: snap.positionMm,
    solvedPositions,
    solvedCircleDiameters,
    snap,
    blocked: false,
    blockerIds: [],
  };
}

export function buildDragState(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
  solver: SketchSolver,
): IdleNodeDragState {
  // Live move: the blocked-move check is throttled (drag end stays exact).
  return solvedToDragState(
    evaluateIdleDrag(sketch, pointId, snap, solver, true).solved,
    pointId,
    snap,
  );
}

function buildMergedOutcome(
  store: DocumentStore,
  sketch: SketchNode,
  pointId: NodeId,
  evaluated: EvaluatedIdleDrag,
): IdleNodeSnapshot {
  const mergeTargetId = evaluated.mergeTargetId as NodeId;
  const result = buildMergeOpenEndsCommands(sketch, pointId, mergeTargetId, evaluated.solved);
  store.dispatchBatch('Close shape', result.commands);
  const updatedSketch = activeSketchFromStore(store);
  const closedShape = updatedSketch
    ? detectSketchProfiles(updatedSketch).profiles.length > 0
    : true;
  return {
    selectedPointId: null,
    hoveredPointId: null,
    hoveredProfileId: null,
    dragState: null,
    pendingBlockedFix: null,
    lastOutcome: {
      kind: 'merged',
      closedShape,
      blocked: false,
      blockerIds: [],
      reachedMm: evaluated.solved.reachedMm,
      targetMm: evaluated.solved.targetMm,
      unlockedDimensionIds: [],
      toast: 'Shape closed · the nodes merged',
    },
  };
}

export function commitIdleDragEnd(
  args: {
    readonly store: DocumentStore;
    readonly projectToSketch: (point: Point2D) => Vec2Mm | null;
    readonly snap: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult;
  },
  solver: SketchSolver,
  snapshot: IdleNodeSnapshot,
  event: DragToolEvent,
): IdleNodeSnapshot {
  const drag = snapshot.dragState;
  const sketch = activeSketchFromStore(args.store);
  if (!drag || !sketch) {
    return { ...snapshot, dragState: null, pendingBlockedFix: null };
  }
  const ptMm = args.projectToSketch(event.position);
  const snap = ptMm ? buildIdleSnap(sketch, drag.pointId, ptMm, args.snap) : drag.snap;
  const evaluated = evaluateIdleDrag(sketch, drag.pointId, snap, solver);

  if (evaluated.canMerge && evaluated.mergeTargetId) {
    return buildMergedOutcome(args.store, sketch, drag.pointId, evaluated);
  }

  const result = buildMoveNodeCommands(sketch, evaluated.solved);
  let committedPartialMove = false;
  if (result.commands.length > 0) {
    committedPartialMove = args.store.dispatchBatch('Move node', result.commands);
  }
  const pendingBlockedFix: PendingBlockedMove | null =
    evaluated.solved.blocked && evaluated.solved.blockerIds.length > 0
      ? {
          sketchId: sketch.id,
          pointId: drag.pointId,
          reachedMm: evaluated.solved.reachedMm,
          targetMm: evaluated.solved.targetMm,
          blockerIds: evaluated.solved.blockerIds,
          committedPartialMove,
          undoDepthAfterLift: args.store.getHistorySnapshot().undoDepth,
        }
      : null;
  return {
    selectedPointId: drag.pointId,
    hoveredPointId: null,
    hoveredProfileId: null,
    dragState: null,
    pendingBlockedFix,
    lastOutcome: {
      kind: 'moved',
      closedShape: false,
      blocked: evaluated.solved.blocked,
      blockerIds: evaluated.solved.blockerIds,
      reachedMm: evaluated.solved.reachedMm,
      targetMm: evaluated.solved.targetMm,
      unlockedDimensionIds: [],
      toast: evaluated.solved.blocked ? 'Move blocked' : 'Node moved',
    },
  };
}
