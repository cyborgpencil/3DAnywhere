import {
  updateSketchDimensionCommand,
  type Command,
  type NodeId,
  type PreviewOverConstraint,
  type SketchNode,
  type UnitSettings,
} from '@3da/core';
import {
  buildApplySolveCommands,
  evaluateEditedDimension,
  measureDimensionValue,
  roundCoordMm,
  type SolveFn,
} from '@3da/sketch';
import type { DimensionTypeOption } from '../dimension/params';

export type ToggleDimensionLockOutcome =
  | {
      readonly kind: 'commit';
      readonly label: string;
      readonly commands: readonly Command[];
    }
  | {
      readonly kind: 'over-constrained';
      readonly overConstraint: PreviewOverConstraint;
    }
  | { readonly kind: 'noop' };

export type EditDimensionCommitOutcome =
  | {
      readonly ok: true;
      readonly label: string;
      readonly commands: readonly Command[];
    }
  | {
      readonly ok: false;
      readonly overConstrained: boolean;
      readonly overConstraint: PreviewOverConstraint | null;
      readonly reason: string;
    };

/** Handles one tap on a dimension label's lock button (dim-02), guarding against over-constraint. */
export function buildToggleDimensionLockAction(
  sketch: SketchNode | null,
  dimensionId: NodeId,
  solve: SolveFn,
  units: UnitSettings,
): ToggleDimensionLockOutcome {
  if (!sketch) return { kind: 'noop' };
  const dim = sketch.dimensions[dimensionId];
  if (!dim || dim.reference) return { kind: 'noop' };

  if (dim.locked) {
    return {
      kind: 'commit',
      label: 'Unlock dimension',
      commands: [updateSketchDimensionCommand(sketch.id, dim.id, { locked: false })],
    };
  }

  const evalRes = evaluateEditedDimension(
    sketch,
    dim.id,
    { locked: true, reference: false },
    solve,
    units,
  );
  if (evalRes.overConstrained && evalRes.overConstraint) {
    return { kind: 'over-constrained', overConstraint: evalRes.overConstraint };
  }
  if (!evalRes.ok) {
    return { kind: 'noop' };
  }

  const trialSketch: SketchNode = {
    ...sketch,
    dimensions: {
      ...sketch.dimensions,
      [dim.id]: { ...dim, locked: true, reference: false },
    },
  };
  return {
    kind: 'commit',
    label: 'Lock dimension',
    commands: [
      updateSketchDimensionCommand(sketch.id, dim.id, { locked: true, reference: false }),
      ...buildApplySolveCommands(trialSketch, evalRes.solveResult, new Set([dim.id])),
    ],
  };
}

function buildSwapBaseSketch(sketch: SketchNode, swapConflictDimId: NodeId | null): SketchNode {
  if (!swapConflictDimId || !sketch.dimensions[swapConflictDimId]) {
    return sketch;
  }
  return {
    ...sketch,
    dimensions: {
      ...sketch.dimensions,
      [swapConflictDimId]: {
        ...sketch.dimensions[swapConflictDimId],
        locked: false,
      },
    },
  };
}

/** Commits an "Edit later" change to an existing dimension (value, Driving/Reference, or swap). */
export function buildEditDimensionCommitCommands(deps: {
  readonly sketch: SketchNode | null;
  readonly dimensionId: NodeId;
  readonly nextValue: number;
  readonly nextType: DimensionTypeOption;
  readonly swapConflictDimId: NodeId | null;
  readonly solve: SolveFn;
  readonly units: UnitSettings;
}): EditDimensionCommitOutcome {
  const { sketch, dimensionId, nextValue, nextType, swapConflictDimId, solve, units } = deps;
  if (!sketch)
    return { ok: false, overConstrained: false, overConstraint: null, reason: 'No active sketch.' };
  const dim = sketch.dimensions[dimensionId];
  if (!dim)
    return {
      ok: false,
      overConstrained: false,
      overConstraint: null,
      reason: 'Dimension not found.',
    };

  if (nextType === 'reference') {
    const measured = measureDimensionValue(sketch, dim);
    return {
      ok: true,
      label: 'Set reference dimension',
      commands: [
        updateSketchDimensionCommand(sketch.id, dim.id, {
          locked: false,
          reference: true,
          ...(measured !== null ? { value: measured } : {}),
        }),
      ],
    };
  }

  const baseSketch = buildSwapBaseSketch(sketch, swapConflictDimId);

  const roundedVal = roundCoordMm(nextValue);
  const evalRes = evaluateEditedDimension(
    baseSketch,
    dim.id,
    { value: roundedVal, locked: true, reference: false },
    solve,
    units,
  );
  if (!evalRes.ok) {
    return {
      ok: false,
      overConstrained: evalRes.overConstrained,
      overConstraint: evalRes.overConstraint,
      reason: evalRes.overConstraint?.message ?? 'Could not solve geometry for that value.',
    };
  }

  const trialSketch: SketchNode = {
    ...baseSketch,
    dimensions: {
      ...baseSketch.dimensions,
      [dim.id]: { ...dim, value: roundedVal, locked: true, reference: false },
    },
  };
  const commands: Command[] = [];
  if (swapConflictDimId && sketch.dimensions[swapConflictDimId]) {
    commands.push(updateSketchDimensionCommand(sketch.id, swapConflictDimId, { locked: false }));
  }
  commands.push(
    updateSketchDimensionCommand(sketch.id, dim.id, {
      value: roundedVal,
      locked: true,
      reference: false,
    }),
  );
  commands.push(...buildApplySolveCommands(trialSketch, evalRes.solveResult, new Set([dim.id])));
  return { ok: true, label: 'Edit dimension', commands };
}
