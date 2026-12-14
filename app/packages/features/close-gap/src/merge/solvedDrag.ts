import type { NodeId, SketchNode, SnapResult, Vec2Mm } from '@3da/core';
import {
  DRAG_REACH_TOL_MM,
  distanceMm,
  isSketchSolveSupersededError,
  type AsyncSketchSolver,
  type SketchSolveInput,
  type SketchSolveResult,
  type SketchSolver,
} from '@3da/sketch';
import { findConstraintsBrokenByMove } from './commands';

export type FrameScheduler = {
  readonly requestFrame: (cb: () => void) => number;
  readonly cancelFrame: (handle: number) => void;
};

export type DragFrameThrottler = {
  readonly schedule: (run: () => void) => void;
  readonly cancel: () => void;
};

export type SolvedDragResult = {
  readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
  readonly circleDiameters: Readonly<Record<NodeId, number>>;
  readonly reachedMm: Vec2Mm;
  readonly targetMm: Vec2Mm;
  readonly blocked: boolean;
  readonly blockerIds: readonly NodeId[];
  readonly ok: boolean;
};

export type EvaluatedIdleDrag = {
  readonly solved: SolvedDragResult;
  readonly canMerge: boolean;
  readonly mergeTargetId: NodeId | null;
};

function collectFallbackPositions(sketch: SketchNode): {
  readonly positions: Record<NodeId, Vec2Mm>;
  readonly circleDiameters: Record<NodeId, number>;
} {
  const positions: Record<NodeId, Vec2Mm> = {};
  const circleDiameters: Record<NodeId, number> = {};
  for (const ent of Object.values(sketch.entities)) {
    if (ent.kind === 'point') {
      positions[ent.id] = { x: ent.xMm, y: ent.yMm };
    } else if (ent.kind === 'circle') {
      circleDiameters[ent.id] = ent.diameterMm;
    }
  }
  return { positions, circleDiameters };
}

function defaultFrameScheduler(): FrameScheduler | null {
  if (
    typeof globalThis.requestAnimationFrame === 'function' &&
    typeof globalThis.cancelAnimationFrame === 'function'
  ) {
    return {
      requestFrame: (cb) => globalThis.requestAnimationFrame(cb),
      cancelFrame: (handle) => {
        globalThis.cancelAnimationFrame(handle);
      },
    };
  }
  return null;
}

/** Coalesces drag-move solves to at most once per animation frame (synchronous if rAF is absent). */
export function createDragFrameThrottler(scheduler?: FrameScheduler): DragFrameThrottler {
  const activeScheduler = scheduler ?? defaultFrameScheduler();
  let pendingHandle: number | null = null;
  let pendingRun: (() => void) | null = null;

  const cancel = (): void => {
    if (pendingHandle !== null && activeScheduler) {
      activeScheduler.cancelFrame(pendingHandle);
    }
    pendingHandle = null;
    pendingRun = null;
  };

  const schedule = (run: () => void): void => {
    if (!activeScheduler) {
      run();
      return;
    }
    pendingRun = run;
    if (pendingHandle !== null) {
      return;
    }
    pendingHandle = activeScheduler.requestFrame(() => {
      pendingHandle = null;
      const nextRun = pendingRun;
      pendingRun = null;
      nextRun?.();
    });
  };

  return { schedule, cancel };
}

type NodeDragOptions = {
  readonly omitConstraintIds?: ReadonlySet<NodeId> | undefined;
  readonly throttleBlockerSearch?: boolean | undefined;
};

type PreparedNodeDrag = {
  readonly fallback: ReturnType<typeof collectFallbackPositions>;
  readonly currentPt: Vec2Mm;
  readonly solveInput: SketchSolveInput;
};

function prepareNodeDragSolve(
  sketch: SketchNode,
  pointId: NodeId,
  targetMm: Vec2Mm,
  options?: NodeDragOptions,
): PreparedNodeDrag {
  const fallback = collectFallbackPositions(sketch);
  const currentPt = fallback.positions[pointId] ?? targetMm;
  let constraints = sketch.constraints;
  if (options?.omitConstraintIds && options.omitConstraintIds.size > 0) {
    const filtered: Record<NodeId, SketchNode['constraints'][string]> = {};
    for (const [id, c] of Object.entries(sketch.constraints)) {
      if (!options.omitConstraintIds.has(id)) {
        filtered[id] = c;
      }
    }
    constraints = filtered;
  }
  return {
    fallback,
    currentPt,
    solveInput: {
      entities: sketch.entities,
      constraints,
      dimensions: sketch.dimensions,
      dragTarget: { pointId, targetMm },
      ...(options?.throttleBlockerSearch === true ? { throttleBlockerSearch: true } : {}),
    },
  };
}

function toSolvedDragResult(
  prepared: PreparedNodeDrag,
  pointId: NodeId,
  targetMm: Vec2Mm,
  res: SketchSolveResult,
): SolvedDragResult {
  const positions = res.ok ? res.positions : prepared.fallback.positions;
  const circleDiameters =
    (res.ok ? res.circleDiameters : undefined) ?? prepared.fallback.circleDiameters;
  const reachedMm = res.reachedMm ?? positions[pointId] ?? prepared.currentPt;
  const blocked = !res.ok || distanceMm(reachedMm, targetMm) > DRAG_REACH_TOL_MM;
  const blockerIds = blocked
    ? res.blockerIds && res.blockerIds.length > 0
      ? res.blockerIds
      : res.conflicts.slice(0, 1).map((c) => c.id)
    : [];
  return {
    positions,
    circleDiameters,
    reachedMm,
    targetMm,
    blocked,
    blockerIds,
    ok: res.ok,
  };
}

function prepareMergeCandidate(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
): {
  readonly targetId: NodeId;
  readonly targetPos: Vec2Mm;
  readonly brokenIds: ReadonlySet<NodeId>;
} | null {
  if (snap.kind !== 'point' || !snap.targetId || !snap.closesLoop) return null;
  const targetEnt = sketch.entities[snap.targetId];
  if (targetEnt?.kind !== 'point') return null;
  const targetPos = { x: targetEnt.xMm, y: targetEnt.yMm };
  return {
    targetId: snap.targetId,
    targetPos,
    brokenIds: new Set(findConstraintsBrokenByMove(sketch, pointId, targetPos)),
  };
}

function finalizeMergeCandidate(
  targetId: NodeId,
  targetPos: Vec2Mm,
  mergeSolve: SolvedDragResult,
): EvaluatedIdleDrag | null {
  const solvedTargetPos = mergeSolve.positions[targetId] ?? targetPos;
  const canMerge =
    !mergeSolve.blocked && distanceMm(mergeSolve.reachedMm, solvedTargetPos) <= DRAG_REACH_TOL_MM;
  return canMerge ? { solved: mergeSolve, canMerge: true, mergeTargetId: targetId } : null;
}

/** Solves an idle node drag against the committed sketch from a temporary dragTarget constraint. */
export function solveNodeDrag(
  sketch: SketchNode,
  pointId: NodeId,
  targetMm: Vec2Mm,
  solver: SketchSolver,
  options?: NodeDragOptions,
): SolvedDragResult {
  const prepared = prepareNodeDragSolve(sketch, pointId, targetMm, options);
  return toSolvedDragResult(prepared, pointId, targetMm, solver.solve(prepared.solveInput));
}

/** Asynchronous worker/adapter variant of `solveNodeDrag` using latest-wins drag coalescing. */
export async function solveNodeDragAsync(
  sketch: SketchNode,
  pointId: NodeId,
  targetMm: Vec2Mm,
  asyncSolver: AsyncSketchSolver,
  options?: NodeDragOptions,
): Promise<SolvedDragResult> {
  const prepared = prepareNodeDragSolve(sketch, pointId, targetMm, options);
  const res = await asyncSolver.solveAsync(prepared.solveInput, { lane: 'drag' });
  return toSolvedDragResult(prepared, pointId, targetMm, res);
}

/** Evaluates an idle drag, allowing Option A open-end merge only when the solver reaches it. */
export function evaluateIdleDrag(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
  solver: SketchSolver,
  live = false,
): EvaluatedIdleDrag {
  const mergeCand = prepareMergeCandidate(sketch, pointId, snap);
  if (mergeCand) {
    const mergeSolve = solveNodeDrag(sketch, pointId, mergeCand.targetPos, solver, {
      omitConstraintIds: mergeCand.brokenIds,
      throttleBlockerSearch: live,
    });
    const merged = finalizeMergeCandidate(mergeCand.targetId, mergeCand.targetPos, mergeSolve);
    if (merged) return merged;
  }
  return {
    solved: solveNodeDrag(sketch, pointId, snap.positionMm, solver, {
      throttleBlockerSearch: live,
    }),
    canMerge: false,
    mergeTargetId: null,
  };
}

/** Asynchronous worker/adapter variant of `evaluateIdleDrag` for live drag frames. */
export async function evaluateIdleDragAsync(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
  asyncSolver: AsyncSketchSolver,
  live = false,
): Promise<EvaluatedIdleDrag> {
  const mergeCand = prepareMergeCandidate(sketch, pointId, snap);
  if (mergeCand) {
    const mergeSolve = await solveNodeDragAsync(sketch, pointId, mergeCand.targetPos, asyncSolver, {
      omitConstraintIds: mergeCand.brokenIds,
      throttleBlockerSearch: live,
    });
    const merged = finalizeMergeCandidate(mergeCand.targetId, mergeCand.targetPos, mergeSolve);
    if (merged) return merged;
  }
  return {
    solved: await solveNodeDragAsync(sketch, pointId, snap.positionMm, asyncSolver, {
      throttleBlockerSearch: live,
    }),
    canMerge: false,
    mergeTargetId: null,
  };
}

/** Dispatches a latest-wins async idle drag solve when an AsyncSketchSolver worker is active. */
export function dispatchAsyncIdleDrag(args: {
  readonly asyncSolver: AsyncSketchSolver;
  readonly sketch: SketchNode;
  readonly pointId: NodeId;
  readonly snap: SnapResult;
  readonly fallbackSolver: SketchSolver;
  readonly isCurrent: () => boolean;
  readonly onSolved: (solved: SolvedDragResult) => void;
}): void {
  void evaluateIdleDragAsync(args.sketch, args.pointId, args.snap, args.asyncSolver, true)
    .then((evaluated) => {
      if (args.isCurrent()) {
        args.onSolved(evaluated.solved);
      }
    })
    .catch((err: unknown) => {
      if (!isSketchSolveSupersededError(err) && args.isCurrent()) {
        args.onSolved(
          evaluateIdleDrag(args.sketch, args.pointId, args.snap, args.fallbackSolver, true).solved,
        );
      }
    });
}
