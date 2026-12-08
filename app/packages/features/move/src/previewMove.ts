import type { NodeId, Vec2Mm, Vec3, Vec3Mm } from '@3da/core';
import { collectMoveSteps } from './applyMoveDelta';
import type { MoveEnv, MoveFailure, MoveOptions, MoveSelection, MoveStep } from './types';

export type MovePreview = {
  readonly ok: true;
  readonly solid: {
    readonly featureIds: readonly NodeId[];
    readonly deltaMm: Vec3Mm;
    readonly rotationDeg?: Vec3 | undefined;
  } | null;
  readonly sketches: readonly {
    readonly sketchId: NodeId;
    readonly deltaMm: Vec3Mm;
    readonly rotationDeg?: Vec3 | undefined;
  }[];
  readonly planes: readonly { readonly planeId: NodeId; readonly deltaMm: Vec3Mm }[];
  readonly entities: {
    readonly sketchId: NodeId;
    readonly entityIds: readonly NodeId[];
    readonly deltaMm: Vec2Mm;
    readonly positions: Readonly<Record<NodeId, Vec2Mm>>;
  } | null;
};

export type MovePreviewResult = MovePreview | MoveFailure;

function scratchIdGenerator() {
  let n = 0;
  return (): NodeId => {
    n += 1;
    return `preview-move-${String(n)}`;
  };
}

function summarizeSteps(steps: readonly MoveStep[]): MovePreview {
  let solid: MovePreview['solid'] = null;
  const sketches: {
    readonly sketchId: NodeId;
    readonly deltaMm: Vec3Mm;
    readonly rotationDeg?: Vec3 | undefined;
  }[] = [];
  const planes: { readonly planeId: NodeId; readonly deltaMm: Vec3Mm }[] = [];
  let entities: MovePreview['entities'] = null;

  for (const step of steps) {
    if (step.targetKind === 'solid') {
      solid = {
        featureIds: step.targetIds,
        deltaMm: step.deltaMm,
        ...(step.rotationDeg ? { rotationDeg: step.rotationDeg } : {}),
      };
    } else if (step.targetKind === 'sketch') {
      for (const sketchId of step.targetIds) {
        sketches.push({
          sketchId,
          deltaMm: step.deltaMm,
          ...(step.rotationDeg ? { rotationDeg: step.rotationDeg } : {}),
        });
      }
    } else if (step.targetKind === 'plane') {
      for (const planeId of step.targetIds) {
        planes.push({ planeId, deltaMm: step.deltaMm });
      }
    } else if (step.sketchId !== undefined) {
      entities = {
        sketchId: step.sketchId,
        entityIds: step.targetIds,
        deltaMm: { x: step.deltaMm.x, y: step.deltaMm.y },
        positions: step.solvedPositions ?? {},
      };
    }
  }
  return { ok: true, solid, sketches, planes, entities };
}

/**
 * Pure trial run of `applyMoveDelta`: computes moved solid/sketch/plane offsets, trial entity
 * positions from the solver, or the exact `MoveFailure` (including `blockerIds`) without
 * mutating the document store or consuming real IDs.
 */
export function previewMove(
  selection: MoveSelection,
  delta: Vec3Mm,
  env: MoveEnv,
  options?: MoveOptions,
): MovePreviewResult {
  const doc = env.store.getDocument();
  const collected = collectMoveSteps(
    doc,
    selection,
    delta,
    {
      ...env,
      nextId: scratchIdGenerator(),
    },
    options,
  );
  if (!collected.ok) return collected;
  return summarizeSteps(collected.steps);
}
