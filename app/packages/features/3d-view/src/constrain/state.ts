import type {
  NodeId,
  ParamFieldState,
  PreviewGeometry,
  SketchConstraintKind,
  SketchNode,
  ToolSolverFacade,
  UnitSettings,
} from '@3da/core';
import {
  buildConstraintsForSelection,
  evaluateCandidateConstraints,
  getApplicableConstraintKinds,
  getEntityDisplayName,
  type OverConstraintEvaluation,
} from '@3da/sketch';

export type ConstrainSessionState = {
  readonly pickedEntityIds: readonly NodeId[];
  readonly selectedKind: SketchConstraintKind | null;
};

const MAX_CONSTRAIN_PICKS = 3;

export function createInitialConstrainState(): ConstrainSessionState {
  return {
    pickedEntityIds: [],
    selectedKind: null,
  };
}

/** Toggles an entity in the Constrain pick list (max 3 picks) and validates selectedKind. */
export function toggleConstrainPick(
  sketch: SketchNode | null,
  state: ConstrainSessionState,
  entityId: NodeId,
): ConstrainSessionState {
  if (!sketch) return state;
  const ent = sketch.entities[entityId];
  if (!ent || ent.kind === 'spline') return state;

  const exists = state.pickedEntityIds.includes(entityId);
  const nextPicks = exists
    ? state.pickedEntityIds.filter((id) => id !== entityId)
    : state.pickedEntityIds.length >= MAX_CONSTRAIN_PICKS
      ? [...state.pickedEntityIds.slice(1), entityId]
      : [...state.pickedEntityIds, entityId];

  const applicable = getApplicableConstraintKinds(sketch, nextPicks);
  const nextKind =
    state.selectedKind && applicable.has(state.selectedKind) ? state.selectedKind : null;

  return {
    pickedEntityIds: nextPicks,
    selectedKind: nextKind,
  };
}

/** Selects a constraint type if it is applicable to the current picks. */
export function selectConstrainKind(
  sketch: SketchNode | null,
  state: ConstrainSessionState,
  kind: SketchConstraintKind,
): ConstrainSessionState {
  const applicable = getApplicableConstraintKinds(sketch, state.pickedEntityIds);
  if (!applicable.has(kind)) {
    return state;
  }
  return { ...state, selectedKind: kind };
}

/** Builds a concise pick summary for the Constrain popup title (e.g. "2 lines", "1 node"). */
export function buildConstrainPickSummary(
  sketch: SketchNode | null,
  pickedEntityIds: readonly NodeId[],
): string {
  if (!sketch || pickedEntityIds.length === 0) return '';
  const counts = { point: 0, line: 0, circle: 0, arc: 0 };
  for (const id of pickedEntityIds) {
    const k = sketch.entities[id]?.kind;
    if (k === 'point' || k === 'line' || k === 'circle' || k === 'arc') {
      counts[k] += 1;
    }
  }
  const parts: string[] = [];
  if (counts.line > 0) parts.push(`${String(counts.line)} ${counts.line === 1 ? 'line' : 'lines'}`);
  if (counts.point > 0)
    parts.push(`${String(counts.point)} ${counts.point === 1 ? 'node' : 'nodes'}`);
  if (counts.circle > 0)
    parts.push(`${String(counts.circle)} ${counts.circle === 1 ? 'circle' : 'circles'}`);
  if (counts.arc > 0) parts.push(`${String(counts.arc)} ${counts.arc === 1 ? 'arc' : 'arcs'}`);
  return parts.join(', ');
}

/** Evaluates the selected constraint against the solver so over-constraint is surfaced before Apply. */
export function evaluateConstrainSession(
  sketch: SketchNode | null,
  state: ConstrainSessionState,
  solver: ToolSolverFacade | undefined,
  units: UnitSettings,
): OverConstraintEvaluation | null {
  if (!sketch || !state.selectedKind || !solver?.solveInput) return null;
  let seq = 0;
  const candidates = buildConstraintsForSelection(
    sketch,
    state.selectedKind,
    state.pickedEntityIds,
    () => {
      seq += 1;
      return `__con_trial_${String(seq)}`;
    },
  );
  if (candidates.length === 0) return null;
  return evaluateCandidateConstraints(sketch, candidates, solver.solveInput, units);
}

export function buildConstrainParamValues(
  sketch: SketchNode | null,
  state: ConstrainSessionState,
): Readonly<Record<string, ParamFieldState>> {
  const applicable = getApplicableConstraintKinds(sketch, state.pickedEntityIds);
  const pickName = (idx: number): string => {
    const id = state.pickedEntityIds[idx];
    return id ? getEntityDisplayName(sketch, id) : '—';
  };
  return {
    constraintKind: { value: state.selectedKind ?? '', locked: false },
    applicableKinds: { value: [...applicable].join(','), locked: false },
    pick1: { value: pickName(0), locked: false },
    pick2: { value: pickName(1), locked: false },
    pick3: { value: pickName(2), locked: false },
    pickSummary: { value: buildConstrainPickSummary(sketch, state.pickedEntityIds), locked: false },
  };
}

export function buildConstrainPreview(
  state: ConstrainSessionState,
  evalResult: OverConstraintEvaluation | null,
): PreviewGeometry | null {
  if (state.pickedEntityIds.length === 0) return null;
  return {
    points: [],
    segments: [],
    highlightedEntityIds: state.pickedEntityIds,
    overConstraint:
      evalResult?.overConstrained && evalResult.overConstraint
        ? evalResult.overConstraint
        : undefined,
  };
}
