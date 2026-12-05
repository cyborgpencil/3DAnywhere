import type { NodeId, SketchNode, SnapResult, Vec2Mm } from '@3da/core';
import { DRAG_REACH_TOL_MM, distanceMm, type SketchSolver } from '@3da/sketch';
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

/** Solves an idle node drag against the committed sketch from a temporary dragTarget constraint. */
export function solveNodeDrag(
  sketch: SketchNode,
  pointId: NodeId,
  targetMm: Vec2Mm,
  solver: SketchSolver,
  options?: {
    readonly omitConstraintIds?: ReadonlySet<NodeId> | undefined;
    readonly throttleBlockerSearch?: boolean | undefined;
  },
): SolvedDragResult {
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

  const res = solver.solve({
    entities: sketch.entities,
    constraints,
    dimensions: sketch.dimensions,
    dragTarget: { pointId, targetMm },
    ...(options?.throttleBlockerSearch === true ? { throttleBlockerSearch: true } : {}),
  });

  const positions = res.ok ? res.positions : fallback.positions;
  const circleDiameters = (res.ok ? res.circleDiameters : undefined) ?? fallback.circleDiameters;
  const reachedMm = res.reachedMm ?? positions[pointId] ?? currentPt;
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

/** Evaluates an idle drag, allowing Option A open-end merge only when the solver reaches it. */
export function evaluateIdleDrag(
  sketch: SketchNode,
  pointId: NodeId,
  snap: SnapResult,
  solver: SketchSolver,
  live = false,
): EvaluatedIdleDrag {
  if (snap.kind === 'point' && snap.targetId && snap.closesLoop) {
    const targetEnt = sketch.entities[snap.targetId];
    if (targetEnt?.kind === 'point') {
      const targetPos = { x: targetEnt.xMm, y: targetEnt.yMm };
      const brokenIds = findConstraintsBrokenByMove(sketch, pointId, targetPos);
      const mergeSolve = solveNodeDrag(sketch, pointId, targetPos, solver, {
        omitConstraintIds: new Set(brokenIds),
        throttleBlockerSearch: live,
      });
      const solvedTargetPos = mergeSolve.positions[snap.targetId] ?? targetPos;
      const canMerge =
        !mergeSolve.blocked &&
        distanceMm(mergeSolve.reachedMm, solvedTargetPos) <= DRAG_REACH_TOL_MM;
      if (canMerge) {
        return {
          solved: mergeSolve,
          canMerge: true,
          mergeTargetId: snap.targetId,
        };
      }
    }
  }

  return {
    solved: solveNodeDrag(sketch, pointId, snap.positionMm, solver, {
      throttleBlockerSearch: live,
    }),
    canMerge: false,
    mergeTargetId: null,
  };
}
