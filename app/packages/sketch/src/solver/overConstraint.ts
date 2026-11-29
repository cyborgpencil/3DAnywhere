import type {
  NodeId,
  PreviewOverConstraint,
  SketchConstraint,
  SketchDimension,
  SketchDimensionKind,
  SketchNode,
  ToolSolvePreviewResult,
  UnitSettings,
} from '@3da/core';
import { formatDimensionDisplayValue } from '../dimensions/placement';
import { getEntityDisplayName } from '../geometry/picking';
import type { SketchSolveResult, SketchSolver } from './types';

export type OverConstraintEvaluation = {
  readonly ok: boolean;
  readonly overConstrained: boolean;
  readonly solveResult: ToolSolvePreviewResult;
  readonly overConstraint: PreviewOverConstraint | null;
};

export type SolveFn = (sketch: SketchNode) => ToolSolvePreviewResult;

/** Adapts a full SketchSolver to the lightweight SolveFn signature. */
export function toSolveFn(solver: SketchSolver): SolveFn {
  return (sketch: SketchNode): ToolSolvePreviewResult => {
    const res: SketchSolveResult = solver.solve(sketch);
    return {
      status: res.status,
      ok: res.ok,
      dof: res.dof,
      positions: res.positions,
      circleDiameters: res.circleDiameters,
      conflictingIds: res.conflicts.map((c) => c.id),
      redundantIds: res.redundantIds,
    };
  };
}

function isOverConstrained(result: ToolSolvePreviewResult): boolean {
  return (
    result.status === 'over-constrained' ||
    result.conflictingIds.length > 0 ||
    result.redundantIds.length > 0
  );
}

function formatConflictDimension(
  sketch: SketchNode,
  dim: SketchDimension,
  units: UnitSettings,
): { readonly valueText: string; readonly entityName: string | null } {
  const valueText = formatDimensionDisplayValue(dim.kind, dim.value, units);
  const firstId = dim.entityIds[0];
  const entityName = firstId ? getEntityDisplayName(sketch, firstId) : null;
  return { valueText, entityName };
}

function scoreConflictCandidate(
  existing: SketchDimension,
  candidates: readonly SketchDimension[],
  reportedIds: ReadonlySet<NodeId>,
): number {
  let score = reportedIds.has(existing.id) ? 100 : 0;
  for (const cand of candidates) {
    if (cand.entityIds.some((id) => existing.entityIds.includes(id))) {
      score += 50;
    }
    if (cand.kind === existing.kind) {
      score += 10;
    }
  }
  return score;
}

function findSwappableDimension(
  sketch: SketchNode,
  trialSketch: SketchNode,
  candidates: readonly SketchDimension[],
  trialResult: ToolSolvePreviewResult,
  solve: SolveFn,
  excludeDimIds: ReadonlySet<NodeId>,
): SketchDimension | null {
  const reportedIds = new Set<NodeId>([...trialResult.conflictingIds, ...trialResult.redundantIds]);
  const existingDriving = Object.values(sketch.dimensions).filter(
    (d) => d.locked && !d.reference && !excludeDimIds.has(d.id),
  );
  if (existingDriving.length === 0) {
    return null;
  }

  // Sort most likely conflicting dimensions first so probing finds the natural partner immediately.
  const ordered = [...existingDriving].sort(
    (a, b) =>
      scoreConflictCandidate(b, candidates, reportedIds) -
      scoreConflictCandidate(a, candidates, reportedIds),
  );

  for (const dim of ordered) {
    const unlockedTrial: SketchNode = {
      ...trialSketch,
      dimensions: {
        ...trialSketch.dimensions,
        [dim.id]: { ...dim, locked: false },
      },
    };
    const probe = solve(unlockedTrial);
    if (probe.ok && !isOverConstrained(probe)) {
      return dim;
    }
  }

  // Fall back to any reported existing driving dimension even if multiple dims overlap.
  return ordered.find((d) => reportedIds.has(d.id)) ?? null;
}

function buildOverConstraintInfo(
  sketch: SketchNode,
  conflictDim: SketchDimension | null,
  units: UnitSettings,
): PreviewOverConstraint {
  if (!conflictDim) {
    return {
      message:
        'Over-constrained. This geometry is already locked by existing constraints. ✓ adds this one as a reference.',
      conflictDimensionId: null,
      conflictValueText: null,
      swapButtonLabel: null,
    };
  }
  const { valueText, entityName } = formatConflictDimension(sketch, conflictDim, units);
  const qualifier = entityName ? ` (${entityName})` : '';
  return {
    message: `Over-constrained. This size is already locked by ${valueText}${qualifier}. ✓ adds this one as a reference.`,
    conflictDimensionId: conflictDim.id,
    conflictValueText: valueText,
    swapButtonLabel: `Use this one · unlock ${valueText}`,
  };
}

/** Evaluates whether adding candidate driving dimensions over-constrains the sketch. */
export function evaluateCandidateDimensions(
  sketch: SketchNode,
  candidates: readonly SketchDimension[],
  solve: SolveFn,
  units: UnitSettings,
): OverConstraintEvaluation {
  const candidateIds = new Set(candidates.map((c) => c.id));
  const nextDims: Record<NodeId, SketchDimension> = { ...sketch.dimensions };
  for (const cand of candidates) {
    nextDims[cand.id] = cand;
  }
  const trialSketch: SketchNode = { ...sketch, dimensions: nextDims };
  const solveResult = solve(trialSketch);

  if (solveResult.ok && !isOverConstrained(solveResult)) {
    return { ok: true, overConstrained: false, solveResult, overConstraint: null };
  }

  const conflictDim = findSwappableDimension(
    sketch,
    trialSketch,
    candidates,
    solveResult,
    solve,
    candidateIds,
  );
  return {
    ok: false,
    overConstrained: true,
    solveResult,
    overConstraint: buildOverConstraintInfo(sketch, conflictDim, units),
  };
}

/** Evaluates editing or re-locking an existing dimension on the sketch. */
export function evaluateEditedDimension(
  sketch: SketchNode,
  dimensionId: NodeId,
  patch: Partial<Pick<SketchDimension, 'value' | 'locked' | 'reference'>>,
  solve: SolveFn,
  units: UnitSettings,
): OverConstraintEvaluation {
  const existing = sketch.dimensions[dimensionId];
  if (!existing) {
    return {
      ok: false,
      overConstrained: false,
      solveResult: {
        status: 'failed',
        ok: false,
        dof: 0,
        positions: {},
        conflictingIds: [],
        redundantIds: [],
      },
      overConstraint: null,
    };
  }
  const updated: SketchDimension = { ...existing, ...patch };
  const trialSketch: SketchNode = {
    ...sketch,
    dimensions: { ...sketch.dimensions, [dimensionId]: updated },
  };
  const solveResult = solve(trialSketch);
  if (solveResult.ok && !isOverConstrained(solveResult)) {
    return { ok: true, overConstrained: false, solveResult, overConstraint: null };
  }
  const conflictDim = findSwappableDimension(
    sketch,
    trialSketch,
    [updated],
    solveResult,
    solve,
    new Set([dimensionId]),
  );
  return {
    ok: false,
    overConstrained: isOverConstrained(solveResult),
    solveResult,
    overConstraint: isOverConstrained(solveResult)
      ? buildOverConstraintInfo(sketch, conflictDim, units)
      : null,
  };
}

/** Evaluates whether adding candidate geometric constraints over-constrains the sketch. */
export function evaluateCandidateConstraints(
  sketch: SketchNode,
  candidates: readonly SketchConstraint[],
  solve: SolveFn,
  units: UnitSettings,
): OverConstraintEvaluation {
  const nextConstraints: Record<NodeId, SketchConstraint> = { ...sketch.constraints };
  for (const c of candidates) {
    nextConstraints[c.id] = c;
  }
  const trialSketch: SketchNode = { ...sketch, constraints: nextConstraints };
  const solveResult = solve(trialSketch);
  if (solveResult.ok && !isOverConstrained(solveResult)) {
    return { ok: true, overConstrained: false, solveResult, overConstraint: null };
  }

  const conflictDim = findSwappableDimension(
    sketch,
    trialSketch,
    [],
    solveResult,
    solve,
    new Set(),
  );
  const msg = conflictDim
    ? `Over-constrained. Conflicts with locked ${formatDimensionDisplayValue(conflictDim.kind, conflictDim.value, units)}.`
    : 'Over-constrained. This constraint conflicts with or duplicates existing constraints.';
  return {
    ok: false,
    overConstrained: true,
    solveResult,
    overConstraint: {
      message: msg,
      conflictDimensionId: conflictDim?.id ?? null,
      conflictValueText: conflictDim
        ? formatDimensionDisplayValue(conflictDim.kind, conflictDim.value, units)
        : null,
      swapButtonLabel: null,
    },
  };
}

/** Returns display prefix/suffix info for a dimension kind. */
export function getDimensionUnitLabel(kind: SketchDimensionKind, units: UnitSettings): string {
  return kind === 'angle' ? '°' : units.displayUnit;
}
