import {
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
  findProfileRegionAtPoint,
  type AsyncSketchSolver,
  type SketchSolver,
} from '@3da/sketch';
import { buildBlockedMoveFixCommands, describeBlockedMove } from './blockedFix';
import {
  activeSketchFromStore,
  buildDragState,
  buildIdleSnap,
  commitIdleDragEnd,
  createInitialDragState,
  solvedToDragState,
  type DragToolEvent,
  type IdleNodeDragState,
  type IdleNodeOutcome,
  type IdleNodeSnapshot,
} from './idleControllerDrag';
import {
  createDragFrameThrottler,
  dispatchAsyncIdleDrag,
  type DragFrameThrottler,
  type FrameScheduler,
} from './solvedDrag';

export type { IdleNodeDragState, IdleNodeOutcome, IdleNodeSnapshot };

export const DEFAULT_PICK_RADIUS_PX = 14;

export type IdleNodeControllerOptions = {
  readonly store: DocumentStore;
  readonly projectToSketch: (point: Point2D) => Vec2Mm | null;
  readonly snap: (pointMm: Vec2Mm, options?: SnapQueryOptions) => SnapResult;
  readonly getViewScalePxPerMm: () => number;
  readonly pickRadiusPx?: number | undefined;
  readonly solver?: SketchSolver | undefined;
  readonly asyncSolver?: AsyncSketchSolver | undefined;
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

function startIdleDrag(args: {
  readonly sketch: SketchNode;
  readonly pointId: NodeId;
  readonly snap: SnapResult;
  readonly options: IdleNodeControllerOptions;
  readonly solver: SketchSolver;
  readonly snapshot: IdleNodeSnapshot;
  readonly publish: (next: IdleNodeSnapshot) => void;
  readonly nextDragSeq: () => number;
  readonly isCurrentDragSeq: (seq: number) => boolean;
  readonly getSnapshot: () => IdleNodeSnapshot;
}): void {
  const {
    sketch,
    pointId,
    snap,
    options,
    solver,
    snapshot,
    publish,
    nextDragSeq,
    isCurrentDragSeq,
    getSnapshot,
  } = args;
  const asyncSolver = options.asyncSolver;
  if (asyncSolver && asyncSolver.getBackend() === 'worker' && asyncSolver.isReady()) {
    const seq = nextDragSeq();
    publish({
      ...snapshot,
      pendingBlockedFix: null,
      dragState: createInitialDragState(sketch, pointId, snap),
    });
    dispatchAsyncIdleDrag({
      asyncSolver,
      sketch,
      pointId,
      snap,
      fallbackSolver: solver,
      isCurrent: () => isCurrentDragSeq(seq) && getSnapshot().dragState !== null,
      onSolved: (solved) => {
        const current = getSnapshot();
        if (current.dragState)
          publish({ ...current, dragState: solvedToDragState(solved, pointId, snap) });
      },
    });
    return;
  }
  publish({
    ...snapshot,
    pendingBlockedFix: null,
    dragState: buildDragState(sketch, pointId, snap, solver),
  });
}

function handleIdleDrag(
  event: DragToolEvent,
  options: IdleNodeControllerOptions,
  solver: SketchSolver,
  throttler: DragFrameThrottler,
  getSnapshot: () => IdleNodeSnapshot,
  publish: (next: IdleNodeSnapshot) => void,
  pickAtScreen: (pt: Point2D) => NodeId | null,
  nextDragSeq: () => number,
  isCurrentDragSeq: (seq: number) => boolean,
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
    options.asyncSolver?.cancelPendingDrag();
    throttler.cancel();
    const ptMm = options.projectToSketch(event.position);
    if (!ptMm) return;
    startIdleDrag({
      sketch,
      pointId: snapshot.selectedPointId,
      snap: buildIdleSnap(sketch, snapshot.selectedPointId, ptMm, options.snap),
      options,
      solver,
      snapshot,
      publish,
      nextDragSeq,
      isCurrentDragSeq,
      getSnapshot,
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
      const pointId = latest.dragState.pointId;
      const snap = buildIdleSnap(latestSketch, pointId, ptMm, options.snap);
      const asyncSolver = options.asyncSolver;
      if (asyncSolver && asyncSolver.getBackend() === 'worker' && asyncSolver.isReady()) {
        const seq = nextDragSeq();
        dispatchAsyncIdleDrag({
          asyncSolver,
          sketch: latestSketch,
          pointId,
          snap,
          fallbackSolver: solver,
          isCurrent: () => isCurrentDragSeq(seq) && getSnapshot().dragState !== null,
          onSolved: (solved) => {
            const current = getSnapshot();
            if (current.dragState)
              publish({ ...current, dragState: solvedToDragState(solved, pointId, snap) });
          },
        });
        return;
      }
      publish({
        ...latest,
        dragState: buildDragState(latestSketch, pointId, snap, solver),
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
    readonly nextDragSeq: () => number;
    readonly isCurrentDragSeq: (seq: number) => boolean;
  },
): void {
  const {
    options,
    solver,
    throttler,
    getSnapshot,
    publish,
    pickAtScreen,
    pickProfileAtScreen,
    nextDragSeq,
    isCurrentDragSeq,
  } = deps;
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
    nextDragSeq();
    options.asyncSolver?.cancelPendingDrag();
    throttler.cancel();
    publish({
      ...snapshot,
      selectedPointId: pickAtScreen(event.position),
      dragState: null,
      pendingBlockedFix: null,
    });
  } else if (event.kind === 'dragStart' || event.kind === 'dragMove') {
    handleIdleDrag(
      event,
      options,
      solver,
      throttler,
      getSnapshot,
      publish,
      pickAtScreen,
      nextDragSeq,
      isCurrentDragSeq,
    );
  } else if (event.kind === 'dragEnd') {
    nextDragSeq();
    options.asyncSolver?.cancelPendingDrag();
    throttler.cancel();
    publish(commitIdleDragEnd(options, solver, snapshot, event));
  } else if (event.kind === 'dragCancel') {
    nextDragSeq();
    options.asyncSolver?.cancelPendingDrag();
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
  let dragSeq = 0;
  const nextDragSeq = (): number => {
    dragSeq += 1;
    return dragSeq;
  };
  const isCurrentDragSeq = (seq: number): boolean => seq === dragSeq;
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
      nextDragSeq();
      options.asyncSolver?.cancelPendingDrag();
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
        nextDragSeq,
        isCurrentDragSeq,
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
