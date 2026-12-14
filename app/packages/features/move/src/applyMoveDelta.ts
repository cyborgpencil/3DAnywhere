import {
  addFeatureCommand,
  isIdentityScale,
  isZeroVec3Deg,
  type Command,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3Mm,
} from '@3da/core';
import { isZeroDelta } from './geometry';
import { planEntityMove, planPlaneMove, planSketchMove, planSolidMove } from './planners';
import { isEmptyMoveSelection } from './selection';
import {
  failure,
  type MoveEnv,
  type MoveFailure,
  type MoveOptions,
  type MovePlan,
  type MoveResult,
  type MoveSelection,
  type MoveStep,
} from './types';

/** Validates a move selection + delta/rotation/scale and builds the ordered per-type steps. */
export function collectMoveSteps(
  doc: ProjectDocument,
  selection: MoveSelection,
  delta: Vec3Mm,
  env: MoveEnv,
  options?: MoveOptions,
): { readonly ok: true; readonly steps: readonly MoveStep[] } | MoveFailure {
  if (isEmptyMoveSelection(selection)) return failure('empty', 'Select something to move.');
  const hasRot =
    !isZeroVec3Deg(options?.rotationDeg) &&
    (selection.solids.length > 0 || (selection.sketches.length > 0 && selection.entities === null));
  const hasScale = !isIdentityScale(options?.scale) && selection.solids.length > 0;
  if (isZeroDelta(delta) && !hasRot && !hasScale) {
    return failure('rejected', 'Enter a transform value first.');
  }
  const plans = plansFor(doc, selection, delta, env, options);
  const steps: MoveStep[] = [];
  for (const plan of plans) {
    if (!plan.ok) return plan;
    steps.push(plan.step);
  }
  return { ok: true, steps };
}

function plansFor(
  doc: ProjectDocument,
  selection: MoveSelection,
  delta: Vec3Mm,
  env: MoveEnv,
  options?: MoveOptions,
) {
  const plans: MovePlan[] = [];
  if (selection.solids.length > 0) {
    plans.push(
      planSolidMove(
        doc,
        selection.solids,
        delta,
        options?.rotationDeg,
        options?.scale,
        options?.pivotMm,
      ),
    );
  }
  if (selection.sketches.length > 0) {
    plans.push(planSketchMove(doc, selection.sketches, delta, env.nextId, options));
  }
  if (selection.planes.length > 0) plans.push(planPlaneMove(doc, selection.planes, delta, options));
  const { entities } = selection;
  if (entities !== null && entities.entityIds.length > 0) {
    plans.push(planEntityMove(doc, entities.sketchId, entities.entityIds, delta, env.solver));
  }
  return plans;
}

function nextMoveNumber(doc: ProjectDocument): number {
  const component = doc.nodes[doc.activeComponentId];
  const moves =
    component?.kind === 'component' ? component.features.filter((f) => f.kind === 'move') : [];
  return moves.length + 1;
}

function verbForStep(step: MoveStep): string {
  const hasDelta = !isZeroDelta(step.deltaMm);
  const hasRot = !isZeroVec3Deg(step.rotationDeg);
  const hasScale = !isIdentityScale(step.scale);
  if (!hasDelta && hasScale && !hasRot) return 'Scale';
  if (!hasDelta && hasRot && !hasScale) return 'Rotate';
  return 'Move';
}

function featureFor(step: MoveStep, number: number, id: NodeId): MoveFeature {
  const verb = verbForStep(step);
  return {
    id,
    kind: 'move',
    name: `${verb} ${String(number)} · ${step.description}`,
    suppressed: false,
    targetKind: step.targetKind,
    targetIds: step.targetIds,
    sketchId: step.sketchId,
    deltaMm: step.deltaMm,
    ...(step.rotationDeg ? { rotationDeg: step.rotationDeg } : {}),
    ...(step.scale ? { scale: step.scale } : {}),
    ...(step.pivotMm ? { pivotMm: step.pivotMm } : {}),
  };
}

/**
 * Translates and/or rotates a selection as ONE undoable command: the per-type document edits
 * (sketch planes, plane origins, solved sketch points) plus one Move row per moved kind on the
 * Features timeline (solid rows are what the kernel replays).
 */
export function applyMoveDelta(
  selection: MoveSelection,
  delta: Vec3Mm,
  env: MoveEnv,
  options?: MoveOptions,
): MoveResult {
  const doc = env.store.getDocument();
  const collected = collectMoveSteps(doc, selection, delta, env, options);
  if (!collected.ok) return collected;
  const { steps } = collected;
  const first = nextMoveNumber(doc);
  const commands: Command[] = [];
  const featureIds: NodeId[] = [];
  steps.forEach((step, index) => {
    const id = env.nextId();
    featureIds.push(id);
    commands.push(...step.commands);
    commands.push(addFeatureCommand(doc.activeComponentId, featureFor(step, first + index, id)));
  });
  const label = `Move ${steps.map((s) => s.description).join(', ')}`;
  if (!env.store.dispatchBatch(label, commands)) {
    return failure('rejected', 'The move could not be applied.');
  }
  const note = steps
    .map((step) => step.note)
    .filter((item): item is string => item !== undefined)
    .join(', ');
  return note.length > 0 ? { ok: true, featureIds, label, note } : { ok: true, featureIds, label };
}
