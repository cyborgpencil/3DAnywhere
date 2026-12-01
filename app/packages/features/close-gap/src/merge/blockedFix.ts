import {
  deleteSketchConstraintCommand,
  updateSketchDimensionCommand,
  type Command,
  type NodeId,
  type SketchDimension,
  type SketchNode,
  type UnitSettings,
  type Vec2Mm,
} from '@3da/core';
import {
  CONSTRAINT_LABEL_BY_KIND,
  buildApplySolveCommands,
  formatDimensionDisplayValue,
  getEntityDisplayName,
  type SketchSolver,
} from '@3da/sketch';
import { solveNodeDrag } from './solvedDrag';

export type PendingBlockedMove = {
  readonly sketchId: NodeId;
  readonly pointId: NodeId;
  readonly reachedMm: Vec2Mm;
  readonly targetMm: Vec2Mm;
  readonly blockerIds: readonly NodeId[];
  readonly committedPartialMove: boolean;
  readonly undoDepthAfterLift: number;
};

export type BlockedFixDescription = {
  readonly primaryBlockerId: NodeId | null;
  readonly blockerSource: 'dimension' | 'constraint' | null;
  readonly extraBlockerCount: number;
  readonly hintText: string;
  readonly promptPrefix: string;
  readonly promptHighlight: string;
  readonly promptSuffix: string;
  readonly toastOnApply: string;
};

function formatBlockedDimensionLabel(dim: SketchDimension, units: UnitSettings): string {
  const val = formatDimensionDisplayValue(dim.kind, dim.value, units);
  switch (dim.kind) {
    case 'diameter':
      return `Ø ${val} ${units.displayUnit}`;
    case 'radius':
      return `R ${val} ${units.displayUnit}`;
    case 'angle':
      return `∠ ${val}`;
    case 'distance-x':
      return `X ${val} ${units.displayUnit}`;
    case 'distance-y':
      return `Y ${val} ${units.displayUnit}`;
    default:
      return `${val} ${units.displayUnit}`;
  }
}

/** Formats the StatusPill warning, Auto-fix prompt text, and apply toast for a blocked move. */
export function describeBlockedMove(
  sketch: SketchNode | null,
  blockerIds: readonly NodeId[],
  units: UnitSettings,
): BlockedFixDescription {
  const primaryId = blockerIds[0] ?? null;
  const extraBlockerCount = Math.max(0, blockerIds.length - 1);
  const extraSuffix = extraBlockerCount > 0 ? ` (+${String(extraBlockerCount)} more)` : '';

  if (sketch && primaryId) {
    const dim = sketch.dimensions[primaryId];
    if (dim) {
      const dimLabel = formatBlockedDimensionLabel(dim, units);
      const entityNames = dim.entityIds.map((id) => getEntityDisplayName(sketch, id)).join(', ');
      const onEntity = entityNames ? ` on ${entityNames}` : '';
      return {
        primaryBlockerId: primaryId,
        blockerSource: 'dimension',
        extraBlockerCount,
        hintText: `Blocked: ${dimLabel}${onEntity} holds this node${extraSuffix}`,
        promptPrefix: 'Make ',
        promptHighlight: dimLabel,
        promptSuffix: ' a reference dimension?',
        toastOnApply: `Applied fix · ${dimLabel} is now reference`,
      };
    }

    const con = sketch.constraints[primaryId];
    if (con) {
      const conLabel = CONSTRAINT_LABEL_BY_KIND[con.kind];
      const entityNames = con.entityIds.map((id) => getEntityDisplayName(sketch, id)).join(', ');
      const onEntity = entityNames ? ` on ${entityNames}` : '';
      return {
        primaryBlockerId: primaryId,
        blockerSource: 'constraint',
        extraBlockerCount,
        hintText: `Blocked: ${conLabel}${onEntity} holds this node${extraSuffix}`,
        promptPrefix: 'Remove ',
        promptHighlight: conLabel,
        promptSuffix: `${onEntity}?`,
        toastOnApply: `Applied fix · removed ${conLabel}`,
      };
    }
  }

  return {
    primaryBlockerId: null,
    blockerSource: null,
    extraBlockerCount: 0,
    hintText: 'Blocked: Constraints hold this node',
    promptPrefix: '',
    promptHighlight: '',
    promptSuffix: '',
    toastOnApply: '',
  };
}

/** Collects all entity IDs referenced by the current blocker dimensions and constraints. */
export function collectBlockedEntityIds(
  sketch: SketchNode | null,
  blockerIds: readonly NodeId[],
): ReadonlySet<NodeId> {
  const ids = new Set<NodeId>();
  if (!sketch) {
    return ids;
  }
  for (const id of blockerIds) {
    const dim = sketch.dimensions[id];
    if (dim) {
      for (const eid of dim.entityIds) ids.add(eid);
    }
    const con = sketch.constraints[id];
    if (con) {
      for (const eid of con.entityIds) ids.add(eid);
    }
  }
  return ids;
}

export type BlockedMoveFixCommandsResult = {
  readonly ok: boolean;
  readonly commands: readonly Command[];
  readonly fixedBlockerId: NodeId | null;
  readonly fixedSource: 'dimension' | 'constraint' | null;
  readonly reachedMm: Vec2Mm;
};

/**
 * Applies Q6.1 fix to the primary blocker (makes a blocking dimension reference or removes a
 * blocking constraint) and re-solves the node to the lift target so both land in one undo step.
 */
export function buildBlockedMoveFixCommands(deps: {
  readonly sketch: SketchNode;
  readonly pointId: NodeId;
  readonly targetMm: Vec2Mm;
  readonly blockerIds: readonly NodeId[];
  readonly solver: SketchSolver;
}): BlockedMoveFixCommandsResult {
  const { sketch, pointId, targetMm, blockerIds, solver } = deps;
  const primaryId = blockerIds[0];
  if (!primaryId) {
    return {
      ok: false,
      commands: [],
      fixedBlockerId: null,
      fixedSource: null,
      reachedMm: targetMm,
    };
  }

  let fixCommand: Command;
  let fixedSource: 'dimension' | 'constraint';
  let fixedSketch: SketchNode;

  const dim = sketch.dimensions[primaryId];
  if (dim) {
    fixedSource = 'dimension';
    fixCommand = updateSketchDimensionCommand(sketch.id, primaryId, {
      locked: false,
      reference: true,
    });
    fixedSketch = {
      ...sketch,
      dimensions: {
        ...sketch.dimensions,
        [primaryId]: { ...dim, locked: false, reference: true },
      },
    };
  } else if (sketch.constraints[primaryId]) {
    fixedSource = 'constraint';
    fixCommand = deleteSketchConstraintCommand(sketch.id, primaryId);
    const nextConstraints = { ...sketch.constraints };
    Reflect.deleteProperty(nextConstraints, primaryId);
    fixedSketch = { ...sketch, constraints: nextConstraints };
  } else {
    return {
      ok: false,
      commands: [],
      fixedBlockerId: null,
      fixedSource: null,
      reachedMm: targetMm,
    };
  }

  const solved = solveNodeDrag(fixedSketch, pointId, targetMm, solver);
  const moveCommands = buildApplySolveCommands(fixedSketch, {
    ok: solved.ok,
    positions: solved.positions,
    circleDiameters: solved.circleDiameters,
  });

  return {
    ok: true,
    commands: [fixCommand, ...moveCommands],
    fixedBlockerId: primaryId,
    fixedSource,
    reachedMm: solved.reachedMm,
  };
}
