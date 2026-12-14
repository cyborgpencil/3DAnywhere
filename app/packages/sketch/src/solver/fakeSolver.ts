import {
  getSketchNode,
  type NodeId,
  type ProjectDocument,
  type SketchConstraint,
  type SketchConstraintKind,
  type SketchDimension,
  type SketchEntity,
  type ToolSolverFacade,
  type Vec2Mm,
} from '@3da/core';
import { solveFakeDrag } from './fakeDragSolver';
import type { SketchSolveInput, SketchSolveResult, SketchSolver, SolverConflict } from './types';

export type FakeSolverOptions = {
  readonly forcedConflicts?: readonly SolverConflict[] | undefined;
  readonly solveOverride?: ((input: SketchSolveInput) => SketchSolveResult) | undefined;
};

const CONSTRAINT_DOF_COST: Readonly<Record<SketchConstraintKind, number>> = {
  fix: 2,
  coincident: 2,
  concentric: 2,
  midpoint: 2,
  symmetric: 2,
  horizontal: 1,
  vertical: 1,
  parallel: 1,
  perpendicular: 1,
  tangent: 1,
  equal: 1,
  'along-x': 2,
  'along-y': 2,
  'along-z': 2,
  'on-plane': 1,
};

function getConstraintDofCost(
  constraint: SketchConstraint,
  entities: Readonly<Record<NodeId, SketchEntity>>,
): number {
  if (constraint.kind === 'coincident' && constraint.entityIds.length >= 2) {
    const a = constraint.entityIds[0] ? entities[constraint.entityIds[0]] : undefined;
    const b = constraint.entityIds[1] ? entities[constraint.entityIds[1]] : undefined;
    if (a && b && (a.kind !== 'point' || b.kind !== 'point')) {
      return 1;
    }
  }
  return CONSTRAINT_DOF_COST[constraint.kind];
}

function canonicalPairKey(ids: readonly NodeId[]): string {
  return [...ids].sort().join('|');
}

function collectInitialPositions(
  entities: Readonly<Record<NodeId, SketchEntity>>,
): Record<NodeId, Vec2Mm> {
  const positions: Record<NodeId, Vec2Mm> = {};
  for (const entity of Object.values(entities)) {
    if (entity.kind === 'point') {
      positions[entity.id] = { x: entity.xMm, y: entity.yMm };
    }
  }
  return positions;
}

function computeTotalDof(entities: Readonly<Record<NodeId, SketchEntity>>): number {
  let dof = 0;
  for (const entity of Object.values(entities)) {
    if (entity.reference === true) continue;
    if (entity.kind === 'point') {
      dof += 2;
    } else if (entity.kind === 'circle') {
      dof += 1;
    } else if (entity.kind === 'ellipse') {
      dof += 3;
    }
  }
  return dof;
}

function resolvePointPair(
  entities: Readonly<Record<NodeId, SketchEntity>>,
  entityIds: readonly NodeId[],
): readonly [NodeId, NodeId] | null {
  if (entityIds.length === 1) {
    const entity = entityIds[0] !== undefined ? entities[entityIds[0]] : undefined;
    if (entity?.kind === 'line') {
      return [entity.startPointId, entity.endPointId];
    }
    return null;
  }
  if (entityIds.length >= 2) {
    const aId = entityIds[0];
    const bId = entityIds[1];
    if (
      aId !== undefined &&
      bId !== undefined &&
      entities[aId]?.kind === 'point' &&
      entities[bId]?.kind === 'point'
    ) {
      return [aId, bId];
    }
  }
  return null;
}

function applyConstraintGeometry(
  constraint: SketchConstraint,
  entities: Readonly<Record<NodeId, SketchEntity>>,
  positions: Record<NodeId, Vec2Mm>,
): void {
  const pair = resolvePointPair(entities, constraint.entityIds);
  if (!pair) {
    return;
  }
  const [aId, bId] = pair;
  const aPos = positions[aId];
  const bPos = positions[bId];
  if (!aPos || !bPos) {
    return;
  }
  const aFixed = entities[aId]?.reference === true;
  const bFixed = entities[bId]?.reference === true;
  if (constraint.kind === 'coincident') {
    if (!bFixed) positions[bId] = { x: aPos.x, y: aPos.y };
    else if (!aFixed) positions[aId] = { x: bPos.x, y: bPos.y };
  } else if (constraint.kind === 'horizontal') {
    if (!bFixed) positions[bId] = { x: bPos.x, y: aPos.y };
    else if (!aFixed) positions[aId] = { x: aPos.x, y: bPos.y };
  } else if (constraint.kind === 'vertical') {
    if (!bFixed) positions[bId] = { x: aPos.x, y: bPos.y };
    else if (!aFixed) positions[aId] = { x: bPos.x, y: aPos.y };
  }
}

function evaluateConstraints(
  input: SketchSolveInput,
  positions: Record<NodeId, Vec2Mm>,
  conflicts: SolverConflict[],
  redundantIds: NodeId[],
): number {
  let removedDof = 0;
  const seenKindTarget = new Map<string, NodeId>();
  const hvTargets = new Map<
    string,
    { readonly kind: 'horizontal' | 'vertical'; readonly id: NodeId }
  >();

  for (const constraint of Object.values(input.constraints)) {
    const missing = constraint.entityIds.some((id) => input.entities[id] === undefined);
    if (missing || constraint.entityIds.length === 0) {
      conflicts.push({
        id: constraint.id,
        source: 'constraint',
        reason: 'Constraint references missing or empty entities.',
        relatedIds: [...constraint.entityIds],
      });
      continue;
    }

    const targetKey = canonicalPairKey(constraint.entityIds);
    const kindKey = `${constraint.kind}:${targetKey}`;
    const duplicateOf = seenKindTarget.get(kindKey);
    if (duplicateOf !== undefined) {
      redundantIds.push(constraint.id);
      conflicts.push({
        id: constraint.id,
        source: 'constraint',
        reason: `Duplicate ${constraint.kind} constraint.`,
        relatedIds: [duplicateOf],
      });
      continue;
    }
    seenKindTarget.set(kindKey, constraint.id);

    if (constraint.kind === 'horizontal' || constraint.kind === 'vertical') {
      const prior = hvTargets.get(targetKey);
      if (prior && prior.kind !== constraint.kind) {
        conflicts.push({
          id: constraint.id,
          source: 'constraint',
          reason: 'Conflicting horizontal and vertical constraints on the same entity.',
          relatedIds: [prior.id],
        });
        continue;
      }
      hvTargets.set(targetKey, { kind: constraint.kind, id: constraint.id });
    }

    applyConstraintGeometry(constraint, input.entities, positions);
    removedDof += getConstraintDofCost(constraint, input.entities);
  }
  return removedDof;
}

function evaluateDimensions(
  input: SketchSolveInput,
  conflicts: SolverConflict[],
  redundantIds: NodeId[],
): number {
  let removedDof = 0;
  const drivingTargets = new Map<string, SketchDimension>();

  for (const dim of Object.values(input.dimensions)) {
    const missing = dim.entityIds.some((id) => input.entities[id] === undefined);
    if (missing || dim.entityIds.length === 0) {
      conflicts.push({
        id: dim.id,
        source: 'dimension',
        reason: 'Dimension references missing or empty entities.',
        relatedIds: [...dim.entityIds],
      });
      continue;
    }
    if (dim.reference || !dim.locked) {
      continue;
    }
    const dimKey = `${dim.kind}:${canonicalPairKey(dim.entityIds)}`;
    const existing = drivingTargets.get(dimKey);
    if (existing) {
      redundantIds.push(dim.id);
      conflicts.push({
        id: dim.id,
        source: 'dimension',
        reason: 'Duplicate or conflicting driving dimension on the same entities.',
        relatedIds: [existing.id],
      });
      continue;
    }
    drivingTargets.set(dimKey, dim);
    removedDof += 1;
  }
  return removedDof;
}

function collectExcessDofConflicts(
  input: SketchSolveInput,
  excessDof: number,
  conflicts: SolverConflict[],
): void {
  let remainingExcess = excessDof;
  const existingIds = new Set(conflicts.map((c) => c.id));
  const dims = Object.values(input.dimensions).filter((d) => d.locked && !d.reference);
  for (let i = dims.length - 1; i >= 0 && remainingExcess > 0; i -= 1) {
    const dim = dims[i];
    if (dim && !existingIds.has(dim.id)) {
      conflicts.push({
        id: dim.id,
        source: 'dimension',
        reason: 'Sketch is over-constrained.',
        relatedIds: [...dim.entityIds],
      });
      existingIds.add(dim.id);
      remainingExcess -= 1;
    }
  }
  const constraints = Object.values(input.constraints);
  for (let i = constraints.length - 1; i >= 0 && remainingExcess > 0; i -= 1) {
    const c = constraints[i];
    if (c && !existingIds.has(c.id)) {
      conflicts.push({
        id: c.id,
        source: 'constraint',
        reason: 'Sketch is over-constrained.',
        relatedIds: [...c.entityIds],
      });
      existingIds.add(c.id);
      remainingExcess -= getConstraintDofCost(c, input.entities);
    }
  }
}

/** Creates a deterministic fake 2D sketch solver for tool and UI unit tests. */
export function createFakeSolver(options?: FakeSolverOptions): SketchSolver {
  return {
    solve: (input: SketchSolveInput): SketchSolveResult => {
      if (options?.solveOverride) {
        return options.solveOverride(input);
      }

      const positions = collectInitialPositions(input.entities);
      const totalDof = computeTotalDof(input.entities);
      const conflicts: SolverConflict[] = [];
      const redundantIds: NodeId[] = [];

      const removedByConstraints = evaluateConstraints(input, positions, conflicts, redundantIds);
      const removedByDimensions = evaluateDimensions(input, conflicts, redundantIds);
      const totalRemoved = removedByConstraints + removedByDimensions;

      if (totalRemoved > totalDof) {
        collectExcessDofConflicts(input, totalRemoved - totalDof, conflicts);
      }
      if (options?.forcedConflicts) {
        conflicts.push(...options.forcedConflicts);
      }

      if (conflicts.length > 0) {
        const firstConflict = conflicts[0];
        const reachedMm = input.dragTarget ? positions[input.dragTarget.pointId] : undefined;
        return {
          status: 'over-constrained',
          ok: false,
          dof: 0,
          positions,
          ...(reachedMm ? { reachedMm, blockerIds: firstConflict ? [firstConflict.id] : [] } : {}),
          conflicts,
          redundantIds,
        };
      }

      const dof = Math.max(0, totalDof - totalRemoved);
      if (input.dragTarget) {
        const dragSolved = solveFakeDrag(input, positions);
        return {
          status: dof === 0 ? 'solved' : 'under-constrained',
          ok: true,
          dof,
          positions: dragSolved.positions,
          ...(dragSolved.reachedMm ? { reachedMm: dragSolved.reachedMm } : {}),
          blockerIds: dragSolved.blockerIds,
          conflicts,
          redundantIds,
        };
      }
      return {
        status: dof === 0 ? 'solved' : 'under-constrained',
        ok: true,
        dof,
        positions,
        conflicts,
        redundantIds,
      };
    },
  };
}

/** Adapts a SketchSolver into the narrow `ToolSolverFacade` expected by `ToolContext`. */
export function createToolSolverFacade(
  solver: SketchSolver,
  getDocument: () => ProjectDocument,
): ToolSolverFacade {
  return {
    solveSketch: (sketchId) => {
      const sketch = getSketchNode(getDocument(), sketchId);
      if (!sketch) {
        return { dof: 0, valid: false };
      }
      const result = solver.solve(sketch);
      return { dof: result.dof, valid: result.ok };
    },
    solveInput: (sketch) => {
      const result = solver.solve(sketch);
      return {
        status: result.status,
        ok: result.ok,
        dof: result.dof,
        positions: result.positions,
        circleDiameters: result.circleDiameters,
        conflictingIds: result.conflicts.map((c) => c.id),
        redundantIds: result.redundantIds,
      };
    },
  };
}
