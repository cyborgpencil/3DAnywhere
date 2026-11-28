import type { NodeId, SketchConstraint, SketchDimension, SketchEntity, Vec2Mm } from '@3da/core';

export type SketchSolveInput = {
  readonly entities: Readonly<Record<NodeId, SketchEntity>>;
  readonly constraints: Readonly<Record<NodeId, SketchConstraint>>;
  readonly dimensions: Readonly<Record<NodeId, SketchDimension>>;
};

export type SketchSolveStatus = 'solved' | 'under-constrained' | 'over-constrained' | 'failed';

export type SolverConflict = {
  readonly id: NodeId;
  readonly source: 'constraint' | 'dimension';
  readonly reason: string;
  readonly relatedIds: readonly NodeId[];
};

export type SketchSolveResult = {
  readonly status: SketchSolveStatus;
  readonly ok: boolean;
  readonly dof: number;
  readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
  readonly conflicts: readonly SolverConflict[];
  readonly redundantIds: readonly NodeId[];
};

export type SketchSolver = {
  readonly solve: (input: SketchSolveInput) => SketchSolveResult;
};
