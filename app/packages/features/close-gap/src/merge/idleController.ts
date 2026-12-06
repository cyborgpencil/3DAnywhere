import {
  getSketchNode,
  type DocumentStore,
  type NodeId,
  type Point2D,
  type SketchNode,
  type SnapQueryOptions,
  type SnapResult,
  type ToolEvent,
  type Unsubscribe,
  type Vec2Mm,
} from '@3da/core';
import {
  buildProfileRegions,
  createFakeSolver,
  detectSketchProfiles,
  distanceMm,
  findPartnerOpenEnds,
  findProfileRegionAtPoint,
  type SketchSolver,
} from '@3da/sketch';
import {
  buildBlockedMoveFixCommands,
  describeBlockedMove,
  type PendingBlockedMove,
} from './blockedFix';
import { buildMergeOpenEndsCommands, buildMoveNodeCommands } from './commands';
import {
  createDragFrameThrottler,
  evaluateIdleDrag,
  type DragFrameThrottler,
  type FrameScheduler,
} from './solvedDrag';

export const DEFAULT_PICK_RADIUS_PX = 14;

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

export type IdleNodeControllerOptions = {
  readonly store: DocumentStore;
  readonly projectToSketch: (point: Point2D) => Vec2Mm | null;
  readonly snap: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult;
  readonly getViewScalePxPerMm: () => number;
  readonly pickRadiusPx?: number | undefined;
  readonly solver?: SketchSolver | undefined;
  readonly frameScheduler?: FrameScheduler | undefined;
};

export type IdleNodeController = {
  readonly handleInput: (event: ToolEvent) => void;
  readonly canDragSelectionAt: (screenPoint: Point2D) => boolean;
  readonly clearSelection: () => void;
  readonly applyPendingBlockedFix: () => boolean;
  readonly dismissPendingBlockedFix: () => void;
  readonly getSnapshot: () => IdleNodeSnapshot;
  readonly subscribe: (listener: () => void) => Unsubscribe;
};

/** Picks the nearest sketch point within pickRadiusPx in sketch space. */
export function pickSketchPoint(
  sketch: SketchNode,
  pointMm: Vec2Mm,
  viewScalePxPerMm: number,
  pickRadiusPx = DEFAULT_PICK_RADIUS_PX,
): NodeId | null {
  const maxDistMm = pickRadiusPx / Math.max(viewScalePxPerMm, 1e-6);
  let bestId: NodeId | null = null;
  let bestDist = maxDistMm;
  let bestIsRef = false;
  for (const entity of Object.values(sketch.entities)) {
    if (entity.kind !== 'point') {
      continue;
    }
    const dist = distanceMm(pointMm, { x: entity.xMm, y: entity.yMm });
    const isRef = entity.reference === true;
    const tied = bestId !== null && Math.abs(dist - bestDist) <= 1e-6;
    const wins = tied ? bestIsRef || !isRef : dist <= bestDist;
    if (wins) {
      bestDist = dist;
      bestId = entity.id;
      bestIsRef = isRef;
    }
  }
  return bestId;
}

function activeSketchFromStore(store: DocumentStore): SketchNode | null {
  const doc = store.getDocument();
  if (doc.activeSketchId === null) {
    return null;
  }
  return getSketchNode(doc, doc.activeSketchId) ?? null;
}

function buildIdleSnap(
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

type DragToolEvent = Extract<ToolEvent, { readonly kind: 'dragStart' | 'dragMove' | 'dragEnd' }>;

function buildDragState(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
  solver: SketchSolver,
): IdleNodeDragState {
  // Live move: the blocked-move check is throttled (drag end below stays exact).
  const evaluated = evaluateIdleDrag(sketch, pointId, snap, solver, true);
  return {
    pointId,
    currentMm: evaluated.solved.reachedMm,
    targetMm: evaluated.solved.targetMm,
    solvedPositions: evaluated.solved.positions,
    solvedCircleDiameters: evaluated.solved.circleDiameters,
    snap,
    blocked: evaluated.solved.blocked,
    blockerIds: evaluated.solved.blockerIds,
  };
}

function commitIdleDragEnd(
  options: IdleNodeControllerOptions,
  solver: SketchSolver,
  snapshot: IdleNodeSnapshot,
  event: DragToolEvent,
): IdleNodeSnapshot {
  const drag = snapshot.dragState;
  const sketch = activeSketchFromStore(options.store);
  if (!drag || !sketch) {
    return { ...snapshot, dragState: null, pendingBlockedFix: null };
  }
  const ptMm = options.projectToSketch(event.position);
  const snap = ptMm ? buildIdleSnap(sketch, drag.pointId, ptMm, options.snap) : drag.snap;
  const evaluated = evaluateIdleDrag(sketch, drag.pointId, snap, solver);

  if (evaluated.canMerge && evaluated.mergeTargetId) {
    const result = buildMergeOpenEndsCommands(
      sketch,
      drag.pointId,
      evaluated.mergeTargetId,
      evaluated.solved,
    );
    options.store.dispatchBatch('Close shape', result.commands);
    const updatedSketch = activeSketchFromStore(options.store);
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

  const result = buildMoveNodeCommands(sketch, evaluated.solved);
  let committedPartialMove = false;
  if (result.commands.length > 0) {
    committedPartialMove = options.store.dispatchBatch('Move node', result.commands);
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
          undoDepthAfterLift: options.store.getHistorySnapshot().undoDepth,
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

function isReferencePoint(sketch: SketchNode | null, pointId: NodeId | null): boolean {
  if (!sketch || pointId === null) return false;
  if (sketch.entities[pointId]?.reference === true) return true;
  return Object.values(sketch.entities).some(
    (e) =>
      e.reference === true &&
      ((e.kind === 'line' && (e.startPointId === pointId || e.endPointId === pointId)) ||
        (e.kind === 'circle' && e.centerPointId === pointId) ||
        (e.kind === 'arc' &&
          (e.startPointId === pointId || e.endPointId === pointId || e.midPointId === pointId)) ||
        (e.kind === 'spline' && e.controlPointIds.includes(pointId))),
  );
}

function handleIdleDrag(
  event: DragToolEvent,
  options: IdleNodeControllerOptions,
  solver: SketchSolver,
  throttler: DragFrameThrottler,
  getSnapshot: () => IdleNodeSnapshot,
  publish: (next: IdleNodeSnapshot) => void,
  pickAtScreen: (pt: Point2D) => NodeId | null,
): void {
  const snapshot = getSnapshot();
  const sketch = activeSketchFromStore(options.store);
  if (!sketch || snapshot.selectedPointId === null) {
    return;
  }
  if (isReferencePoint(sketch, snapshot.selectedPointId)) {
    return;
  }
  if (event.kind === 'dragStart') {
    if (pickAtScreen(event.start) !== snapshot.selectedPointId) {
      return;
    }
    throttler.cancel();
    const ptMm = options.projectToSketch(event.position);
    if (!ptMm) return;
    const pointId = snapshot.selectedPointId;
    const snap = buildIdleSnap(sketch, pointId, ptMm, options.snap);
    publish({
      ...snapshot,
      pendingBlockedFix: null,
      dragState: buildDragState(sketch, pointId, snap, solver),
    });
    return;
  }
  if (event.kind === 'dragMove') {
    if (!snapshot.dragState) return;
    const targetScreen = event.position;
    throttler.schedule(() => {
      const latest = getSnapshot();
      const latestSketch = activeSketchFromStore(options.store);
      if (!latest.dragState || !latestSketch) return;
      const ptMm = options.projectToSketch(targetScreen);
      if (!ptMm) return;
      const snap = buildIdleSnap(latestSketch, latest.dragState.pointId, ptMm, options.snap);
      publish({
        ...latest,
        dragState: buildDragState(latestSketch, latest.dragState.pointId, snap, solver),
      });
    });
  }
}

function handleIdleInputEvent(
  event: ToolEvent,
  deps: {
    readonly options: IdleNodeControllerOptions;
    readonly solver: SketchSolver;
    readonly throttler: DragFrameThrottler;
    readonly getSnapshot: () => IdleNodeSnapshot;
    readonly publish: (next: IdleNodeSnapshot) => void;
    readonly pickAtScreen: (pt: Point2D) => NodeId | null;
    readonly pickProfileAtScreen: (pt: Point2D) => string | null;
  },
): void {
  const { options, solver, throttler, getSnapshot, publish, pickAtScreen, pickProfileAtScreen } =
    deps;
  const snapshot = getSnapshot();
  if (event.kind === 'hover') {
    const hoveredPointId = pickAtScreen(event.position);
    const hoveredProfileId = hoveredPointId === null ? pickProfileAtScreen(event.position) : null;
    if (
      hoveredPointId !== snapshot.hoveredPointId ||
      hoveredProfileId !== snapshot.hoveredProfileId
    ) {
      publish({ ...snapshot, hoveredPointId, hoveredProfileId });
    }
  } else if (event.kind === 'hoverEnd') {
    if (snapshot.hoveredPointId !== null || snapshot.hoveredProfileId !== null) {
      publish({ ...snapshot, hoveredPointId: null, hoveredProfileId: null });
    }
  } else if (event.kind === 'tap') {
    throttler.cancel();
    publish({
      ...snapshot,
      selectedPointId: pickAtScreen(event.position),
      dragState: null,
      pendingBlockedFix: null,
    });
  } else if (event.kind === 'dragStart' || event.kind === 'dragMove') {
    handleIdleDrag(event, options, solver, throttler, getSnapshot, publish, pickAtScreen);
  } else if (event.kind === 'dragEnd') {
    throttler.cancel();
    publish(commitIdleDragEnd(options, solver, snapshot, event));
  } else if (event.kind === 'dragCancel') {
    throttler.cancel();
    if (snapshot.dragState !== null || snapshot.pendingBlockedFix !== null) {
      publish({ ...snapshot, dragState: null, pendingBlockedFix: null });
    }
  }
}

function executePendingBlockedFix(
  options: IdleNodeControllerOptions,
  solver: SketchSolver,
  getSnapshot: () => IdleNodeSnapshot,
  publish: (next: IdleNodeSnapshot) => void,
): boolean {
  const snapshot = getSnapshot();
  const pending = snapshot.pendingBlockedFix;
  if (!pending) return false;
  if (
    pending.committedPartialMove &&
    options.store.getHistorySnapshot().undoDepth === pending.undoDepthAfterLift
  ) {
    options.store.undo();
  }
  const sketch = activeSketchFromStore(options.store);
  if (!sketch || sketch.id !== pending.sketchId) {
    publish({ ...getSnapshot(), pendingBlockedFix: null });
    return false;
  }
  const fix = buildBlockedMoveFixCommands({
    sketch,
    pointId: pending.pointId,
    targetMm: pending.targetMm,
    blockerIds: pending.blockerIds,
    solver,
  });
  if (!fix.ok || fix.commands.length === 0) {
    publish({ ...getSnapshot(), pendingBlockedFix: null });
    return false;
  }
  const desc = describeBlockedMove(sketch, pending.blockerIds, options.store.getDocument().units);
  const committed = options.store.dispatchBatch('Apply blocked-move fix', fix.commands);
  publish({
    ...getSnapshot(),
    pendingBlockedFix: null,
    lastOutcome: {
      kind: 'moved',
      closedShape: false,
      blocked: false,
      blockerIds: [],
      reachedMm: fix.reachedMm,
      targetMm: pending.targetMm,
      unlockedDimensionIds:
        fix.fixedSource === 'dimension' && fix.fixedBlockerId ? [fix.fixedBlockerId] : [],
      toast: desc.toastOnApply,
    },
  });
  return committed;
}

function clearIdleSelectionState(
  throttler: DragFrameThrottler,
  getSnapshot: () => IdleNodeSnapshot,
  publish: (next: IdleNodeSnapshot) => void,
): void {
  throttler.cancel();
  const snapshot = getSnapshot();
  if (
    snapshot.selectedPointId !== null ||
    snapshot.hoveredPointId !== null ||
    snapshot.hoveredProfileId !== null ||
    snapshot.dragState !== null ||
    snapshot.pendingBlockedFix !== null
  ) {
    publish({
      ...snapshot,
      selectedPointId: null,
      hoveredPointId: null,
      hoveredProfileId: null,
      dragState: null,
      pendingBlockedFix: null,
    });
  }
}

/** Manages idle-mode sketch node tap selection, solver-driven drag, and Option A close-gap merge. */
export function createIdleNodeController(options: IdleNodeControllerOptions): IdleNodeController {
  const pickRadiusPx = options.pickRadiusPx ?? DEFAULT_PICK_RADIUS_PX;
  const solver = options.solver ?? createFakeSolver();
  const throttler = createDragFrameThrottler(options.frameScheduler);
  const listeners = new Set<() => void>();
  let snapshot: IdleNodeSnapshot = {
    selectedPointId: null,
    hoveredPointId: null,
    hoveredProfileId: null,
    dragState: null,
    lastOutcome: null,
    pendingBlockedFix: null,
  };

  const publish = (next: IdleNodeSnapshot): void => {
    snapshot = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const pickAtScreen = (screenPoint: Point2D): NodeId | null => {
    const sketch = activeSketchFromStore(options.store);
    const ptMm = options.projectToSketch(screenPoint);
    return sketch && ptMm
      ? pickSketchPoint(sketch, ptMm, options.getViewScalePxPerMm(), pickRadiusPx)
      : null;
  };

  const pickProfileAtScreen = (screenPoint: Point2D): string | null => {
    const sketch = activeSketchFromStore(options.store);
    const ptMm = options.projectToSketch(screenPoint);
    if (!sketch || !ptMm) return null;
    const regions = buildProfileRegions(detectSketchProfiles(sketch).profiles);
    return findProfileRegionAtPoint(ptMm, regions)?.outer.id ?? null;
  };

  return {
    canDragSelectionAt: (screenPoint) =>
      snapshot.selectedPointId !== null &&
      !isReferencePoint(activeSketchFromStore(options.store), snapshot.selectedPointId) &&
      pickAtScreen(screenPoint) === snapshot.selectedPointId,
    clearSelection: () => {
      clearIdleSelectionState(throttler, () => snapshot, publish);
    },
    applyPendingBlockedFix: () =>
      executePendingBlockedFix(options, solver, () => snapshot, publish),
    dismissPendingBlockedFix: () => {
      if (snapshot.pendingBlockedFix !== null) {
        publish({ ...snapshot, pendingBlockedFix: null });
      }
    },
    handleInput: (event) => {
      handleIdleInputEvent(event, {
        options,
        solver,
        throttler,
        getSnapshot: () => snapshot,
        publish,
        pickAtScreen,
        pickProfileAtScreen,
      });
    },
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
