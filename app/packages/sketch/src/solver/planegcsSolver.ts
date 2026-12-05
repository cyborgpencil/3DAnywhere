import type { NodeId, Vec2Mm } from '@3da/core';
import { Algorithm, make_gcs_wrapper, SolveStatus, type GcsWrapper } from '@salusoft89/planegcs';
import planegcsWasmUrl from '@salusoft89/planegcs/dist/planegcs_dist/planegcs.wasm?url';
import { roundCoordMm } from '../geometry/primitives';
import { createFakeSolver } from './fakeSolver';
import { createBlockerSearchThrottle, type BlockerSearchThrottle } from './blockerThrottle';
import { findFirstDragBlocker } from './dragBlockers';
import {
  buildPlanegcsModel,
  type ArcSolverMeta,
  type ConstraintRefEntry,
  type MappedPlanegcsModel,
} from './planegcsMapper';
import type {
  ManagedSketchSolver,
  PlanegcsSketchSolver,
  PlanegcsSolverOptions,
  SketchSolveInput,
  SketchSolveResult,
  SolverConflict,
} from './types';

const DEFAULT_MAX_ITERATIONS = 200;
const DEFAULT_CONVERGENCE_THRESHOLD = 1e-8;
const DEFAULT_TIMEOUT_MS = 500;

function collectLastGoodGeometry(input: SketchSolveInput): {
  readonly positions: Record<NodeId, Vec2Mm>;
  readonly circleDiameters: Record<NodeId, number>;
} {
  const positions: Record<NodeId, Vec2Mm> = {};
  const circleDiameters: Record<NodeId, number> = {};
  for (const entity of Object.values(input.entities)) {
    if (entity.kind === 'point') {
      positions[entity.id] = { x: entity.xMm, y: entity.yMm };
    } else if (entity.kind === 'circle') {
      circleDiameters[entity.id] = entity.diameterMm;
    }
  }
  return { positions, circleDiameters };
}

function resolveWasmLocation(options?: PlanegcsSolverOptions): string | undefined {
  if (options?.useDefaultLocateFile) {
    return undefined;
  }
  if (options?.wasmUrl !== undefined) {
    return options.wasmUrl;
  }
  const maybeNode = globalThis as {
    readonly process?: { readonly versions?: { readonly node?: string } };
  };
  return typeof maybeNode.process?.versions?.node === 'string' ? undefined : planegcsWasmUrl;
}

function mapRawIdsToConflicts(
  rawIds: readonly string[],
  refs: ReadonlyMap<string, ConstraintRefEntry>,
  reason: string,
): { readonly conflicts: SolverConflict[]; readonly ids: NodeId[] } {
  const seen = new Set<NodeId>();
  const conflicts: SolverConflict[] = [];
  const ids: NodeId[] = [];
  for (const rawId of rawIds) {
    const entry = refs.get(rawId);
    if (!entry || seen.has(entry.id)) {
      continue;
    }
    seen.add(entry.id);
    ids.push(entry.id);
    conflicts.push({
      id: entry.id,
      source: entry.source,
      reason,
      relatedIds: [],
    });
  }
  return { conflicts, ids };
}

function extractSolvedGeometry(
  wrapper: GcsWrapper,
  model: MappedPlanegcsModel,
  fallbackPositions: Readonly<Record<NodeId, Vec2Mm>>,
  fallbackDiameters: Readonly<Record<NodeId, number>>,
): {
  readonly valid: boolean;
  readonly positions: Record<NodeId, Vec2Mm>;
  readonly circleDiameters: Record<NodeId, number>;
} {
  const positions: Record<NodeId, Vec2Mm> = { ...fallbackPositions };
  const circleDiameters: Record<NodeId, number> = { ...fallbackDiameters };

  for (const ptId of model.pointIds) {
    const pt = wrapper.sketch_index.get_sketch_point(ptId);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      return {
        valid: false,
        positions: { ...fallbackPositions },
        circleDiameters: { ...fallbackDiameters },
      };
    }
    positions[ptId] = { x: roundCoordMm(pt.x), y: roundCoordMm(pt.y) };
  }

  for (const circleId of model.circleIds) {
    const cir = wrapper.sketch_index.get_sketch_circle(circleId);
    if (!Number.isFinite(cir.radius) || cir.radius <= 1e-6) {
      return {
        valid: false,
        positions: { ...fallbackPositions },
        circleDiameters: { ...fallbackDiameters },
      };
    }
    circleDiameters[circleId] = roundCoordMm(cir.radius * 2);
  }

  for (const arcMeta of model.arcs) {
    if (!updateArcMidPointPosition(wrapper, arcMeta, positions)) {
      return {
        valid: false,
        positions: { ...fallbackPositions },
        circleDiameters: { ...fallbackDiameters },
      };
    }
  }

  return { valid: true, positions, circleDiameters };
}

function updateArcMidPointPosition(
  wrapper: GcsWrapper,
  meta: ArcSolverMeta,
  positions: Record<NodeId, Vec2Mm>,
): boolean {
  if (meta.externalMidPoint) {
    return true;
  }
  const arc = wrapper.sketch_index.get_sketch_arc(meta.arcId);
  const center = wrapper.sketch_index.get_sketch_point(meta.centerId);
  if (
    !Number.isFinite(center.x) ||
    !Number.isFinite(center.y) ||
    !Number.isFinite(arc.radius) ||
    !Number.isFinite(arc.start_angle) ||
    !Number.isFinite(arc.end_angle) ||
    arc.radius <= 1e-6
  ) {
    return false;
  }
  let diff = (arc.end_angle - arc.start_angle) % (Math.PI * 2);
  if (diff <= 0) {
    diff += Math.PI * 2;
  }
  const midAngle = arc.start_angle + diff / 2;
  positions[meta.midPointId] = {
    x: roundCoordMm(center.x + arc.radius * Math.cos(midAngle)),
    y: roundCoordMm(center.y + arc.radius * Math.sin(midAngle)),
  };
  return true;
}

function pushAndSolveWithFallback(
  wrapper: GcsWrapper,
  model: MappedPlanegcsModel,
  maxIterations: number,
  convergenceThreshold: number,
): SolveStatus {
  wrapper.clear_data();
  wrapper.set_max_iterations(maxIterations);
  wrapper.set_convergence_threshold(convergenceThreshold);
  wrapper.push_primitives_and_params([...model.primitives]);
  const status = wrapper.solve(Algorithm.DogLeg);
  const hasConflict =
    wrapper.has_gcs_conflicting_constraints() ||
    wrapper.has_gcs_redundant_constraints() ||
    wrapper.has_gcs_partially_redundant_constraints();

  if (!hasConflict && status !== SolveStatus.Success && status !== SolveStatus.Converged) {
    wrapper.clear_data();
    wrapper.set_max_iterations(maxIterations);
    wrapper.set_convergence_threshold(convergenceThreshold);
    wrapper.push_primitives_and_params([...model.primitives]);
    return wrapper.solve(Algorithm.LevenbergMarquardt);
  }
  return status;
}

function buildOverConstrainedResult(
  wrapper: GcsWrapper,
  model: MappedPlanegcsModel,
  lastGood: ReturnType<typeof collectLastGoodGeometry>,
): SketchSolveResult {
  const conflictingRaw = wrapper.has_gcs_conflicting_constraints()
    ? wrapper.get_gcs_conflicting_constraints()
    : [];
  const redundantRaw = [
    ...(wrapper.has_gcs_redundant_constraints() ? wrapper.get_gcs_redundant_constraints() : []),
    ...(wrapper.has_gcs_partially_redundant_constraints()
      ? wrapper.get_gcs_partially_redundant_constraints()
      : []),
  ];

  const conflicting = mapRawIdsToConflicts(
    conflictingRaw,
    model.constraintRefs,
    'Conflicting constraint or driving dimension.',
  );
  const redundant = mapRawIdsToConflicts(
    redundantRaw,
    model.constraintRefs,
    'Redundant constraint or driving dimension.',
  );

  const conflictMap = new Map<NodeId, SolverConflict>();
  for (const c of [...model.skippedConflicts, ...conflicting.conflicts, ...redundant.conflicts]) {
    if (!conflictMap.has(c.id)) {
      conflictMap.set(c.id, c);
    }
  }
  const allConflicts = [...conflictMap.values()];
  const redundantIds = redundant.ids;
  const rawDof = wrapper.gcs.dof();

  return {
    status: 'over-constrained',
    ok: false,
    dof: rawDof >= 0 ? rawDof : 0,
    positions: lastGood.positions,
    circleDiameters: lastGood.circleDiameters,
    conflicts: allConflicts,
    redundantIds,
  };
}

function buildFailedResult(
  lastGood: ReturnType<typeof collectLastGoodGeometry>,
  error: string,
  dof = -1,
  timedOut?: boolean,
): SketchSolveResult {
  return {
    status: 'failed',
    ok: false,
    dof,
    positions: lastGood.positions,
    circleDiameters: lastGood.circleDiameters,
    conflicts: [],
    redundantIds: [],
    error,
    ...(timedOut ? { timedOut: true } : {}),
  };
}

function finalizeSolveOutcome(
  wrapper: GcsWrapper,
  model: MappedPlanegcsModel,
  status: SolveStatus,
  lastGood: ReturnType<typeof collectLastGoodGeometry>,
): SketchSolveResult {
  const hasConflict =
    model.skippedConflicts.length > 0 ||
    wrapper.has_gcs_conflicting_constraints() ||
    wrapper.has_gcs_redundant_constraints() ||
    wrapper.has_gcs_partially_redundant_constraints();
  if (hasConflict) {
    return buildOverConstrainedResult(wrapper, model, lastGood);
  }
  if (status !== SolveStatus.Success && status !== SolveStatus.Converged) {
    return buildFailedResult(
      lastGood,
      `planegcs failed to converge (status ${String(status)}).`,
      Math.max(0, wrapper.gcs.dof()),
    );
  }
  wrapper.apply_solution();
  const extracted = extractSolvedGeometry(
    wrapper,
    model,
    lastGood.positions,
    lastGood.circleDiameters,
  );
  if (!extracted.valid) {
    return buildFailedResult(
      lastGood,
      'planegcs produced non-finite or degenerate geometry.',
      Math.max(0, wrapper.gcs.dof()),
    );
  }
  const dof = Math.max(0, wrapper.gcs.dof());
  return {
    status: dof === 0 ? 'solved' : 'under-constrained',
    ok: true,
    dof,
    positions: extracted.positions,
    circleDiameters: extracted.circleDiameters,
    conflicts: [],
    redundantIds: [],
  };
}

function solveSinglePass(
  wrapper: GcsWrapper,
  input: SketchSolveInput,
  options: PlanegcsSolverOptions | undefined,
): SketchSolveResult {
  const lastGood = collectLastGoodGeometry(input);
  const model = buildPlanegcsModel(input);
  if (model.pointIds.length === 0 && model.circleIds.length === 0 && model.arcs.length === 0) {
    return {
      status: 'solved',
      ok: true,
      dof: 0,
      positions: lastGood.positions,
      circleDiameters: lastGood.circleDiameters,
      conflicts: [],
      redundantIds: [],
    };
  }

  const now = options?.now ?? (() => performance.now());
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxIterations = options?.maxIterations ?? DEFAULT_MAX_ITERATIONS;
  const convergenceThreshold = options?.convergenceThreshold ?? DEFAULT_CONVERGENCE_THRESHOLD;
  const startMs = now();

  try {
    const status = pushAndSolveWithFallback(wrapper, model, maxIterations, convergenceThreshold);
    const elapsedMs = now() - startMs;
    if (elapsedMs > timeoutMs) {
      return buildFailedResult(
        lastGood,
        `Sketch solver timed out after ${elapsedMs.toFixed(1)} ms.`,
        -1,
        true,
      );
    }
    return finalizeSolveOutcome(wrapper, model, status, lastGood);
  } catch (err: unknown) {
    return buildFailedResult(lastGood, err instanceof Error ? err.message : String(err));
  }
}

function solveWithPlanegcsWrapper(
  wrapper: GcsWrapper,
  input: SketchSolveInput,
  options: PlanegcsSolverOptions | undefined,
  blockerThrottle: BlockerSearchThrottle,
): SketchSolveResult {
  const primary = solveSinglePass(wrapper, input, options);
  const dragTarget = input.dragTarget;
  if (!dragTarget || input.entities[dragTarget.pointId]?.kind !== 'point') {
    return primary;
  }
  const reachedMm = primary.positions[dragTarget.pointId];
  if (!reachedMm) {
    return primary;
  }
  const firstConflict = primary.conflicts[0];
  if (!primary.ok && firstConflict) {
    return { ...primary, reachedMm, blockerIds: [firstConflict.id] };
  }
  const search = (): readonly NodeId[] =>
    findFirstDragBlocker(input, reachedMm, (candInput) => {
      const res = solveSinglePass(wrapper, candInput, options);
      return { ok: res.ok, reachedMm: res.positions[dragTarget.pointId] };
    });
  const blockerIds = primary.timedOut
    ? []
    : input.throttleBlockerSearch === true
      ? blockerThrottle.run(input, reachedMm, search)
      : search();
  return { ...primary, reachedMm, blockerIds };
}

/** Creates a synchronous SketchSolver backed by an initialized planegcs GcsWrapper. */
export function createPlanegcsSolverFromWrapper(
  wrapper: GcsWrapper,
  options?: PlanegcsSolverOptions,
): PlanegcsSketchSolver {
  let disposed = false;
  const blockerThrottle = createBlockerSearchThrottle(
    options?.now ?? (() => performance.now()),
    options?.blockerSearchIntervalMs,
  );
  return {
    solve: (input: SketchSolveInput): SketchSolveResult => {
      if (disposed) {
        const lastGood = collectLastGoodGeometry(input);
        const reachedMm = input.dragTarget
          ? lastGood.positions[input.dragTarget.pointId]
          : undefined;
        return {
          status: 'failed',
          ok: false,
          dof: -1,
          positions: lastGood.positions,
          circleDiameters: lastGood.circleDiameters,
          ...(reachedMm ? { reachedMm, blockerIds: [] } : {}),
          conflicts: [],
          redundantIds: [],
          error: 'planegcs solver has been disposed.',
        };
      }
      return solveWithPlanegcsWrapper(wrapper, input, options, blockerThrottle);
    },
    dispose: () => {
      if (!disposed) {
        disposed = true;
        wrapper.destroy_gcs_module();
      }
    },
  };
}

/** Loads the planegcs WASM module and returns an initialized PlanegcsSketchSolver. */
export async function initPlanegcsSolver(
  options?: PlanegcsSolverOptions,
): Promise<PlanegcsSketchSolver> {
  const wasmLocation = resolveWasmLocation(options);
  const wrapper = await make_gcs_wrapper(wasmLocation);
  return createPlanegcsSolverFromWrapper(wrapper, options);
}

/**
 * Runtime solver adapter: loads planegcs WASM immediately, falling back to FakeSolver
 * only until WASM initialization completes (~20 ms) so synchronous callers never crash.
 */
export function createManagedPlanegcsSolver(options?: PlanegcsSolverOptions): ManagedSketchSolver {
  const fallback = createFakeSolver();
  const listeners = new Set<() => void>();
  let realSolver: PlanegcsSketchSolver | null = null;
  let disposed = false;
  let initFailed = false;

  const ready = initPlanegcsSolver(options)
    .then((solver) => {
      if (disposed) {
        solver.dispose();
        return;
      }
      realSolver = solver;
      for (const listener of [...listeners]) {
        listener();
      }
    })
    .catch(() => {
      initFailed = true;
    });

  return {
    ready,
    isReady: () => realSolver !== null,
    subscribeReady: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    solve: (input) => {
      if (realSolver) {
        return realSolver.solve(input);
      }
      if (initFailed) {
        const lastGood = collectLastGoodGeometry(input);
        const reachedMm = input.dragTarget
          ? lastGood.positions[input.dragTarget.pointId]
          : undefined;
        return {
          status: 'failed',
          ok: false,
          dof: -1,
          positions: lastGood.positions,
          circleDiameters: lastGood.circleDiameters,
          ...(reachedMm ? { reachedMm, blockerIds: [] } : {}),
          conflicts: [],
          redundantIds: [],
          error: 'planegcs WASM failed to initialize.',
        };
      }
      return fallback.solve(input);
    },
    dispose: () => {
      disposed = true;
      realSolver?.dispose();
      realSolver = null;
      listeners.clear();
    },
  };
}
