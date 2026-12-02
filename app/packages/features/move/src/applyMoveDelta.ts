import {
  addFeatureCommand,
  type Command,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3Mm,
} from '@3da/core';
import { isZeroDelta } from './geometry';
import { planEntityMove, planPlaneMove, planSketchMove, planSolidMove } from './planners';
import {
  failure,
  type MoveEnv,
  type MovePlan,
  type MoveResult,
  type MoveSelection,
  type MoveStep,
} from './types';

export const EMPTY_MOVE_SELECTION: MoveSelection = {
  solids: [],
  sketches: [],
  planes: [],
  entities: null,
};

export function isEmptyMoveSelection(selection: MoveSelection): boolean {
  return (
    selection.solids.length === 0 &&
    selection.sketches.length === 0 &&
    selection.planes.length === 0 &&
    (selection.entities === null || selection.entities.entityIds.length === 0)
  );
}

function plansFor(doc: ProjectDocument, selection: MoveSelection, delta: Vec3Mm, env: MoveEnv) {
  const plans: MovePlan[] = [];
  if (selection.solids.length > 0) plans.push(planSolidMove(doc, selection.solids, delta));
  if (selection.sketches.length > 0) {
    plans.push(planSketchMove(doc, selection.sketches, delta, env.nextId));
  }
  if (selection.planes.length > 0) plans.push(planPlaneMove(doc, selection.planes, delta));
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

function featureFor(step: MoveStep, number: number, id: NodeId): MoveFeature {
  return {
    id,
    kind: 'move',
    name: `Move ${String(number)} · ${step.description}`,
    suppressed: false,
    targetKind: step.targetKind,
    targetIds: step.targetIds,
    sketchId: step.sketchId,
    deltaMm: step.deltaMm,
  };
}

/**
 * Translates a selection by a world vector as ONE undoable command: the per-type document edits
 * (sketch planes, plane origins, solved sketch points) plus one Move row per moved kind on the
 * Features timeline (solid rows are what the kernel replays). Nothing is committed unless every
 * part can move; a refusal says why, and a locked dimension or constraint that holds a sketch
 * entity comes back as `blockerIds` for the existing blocked-move wording.
 *
 * Entity moves read only the in-plane (sketch X / Y) part of `delta`.
 */
export function applyMoveDelta(selection: MoveSelection, delta: Vec3Mm, env: MoveEnv): MoveResult {
  const doc = env.store.getDocument();
  if (isEmptyMoveSelection(selection)) return failure('empty', 'Select something to move.');
  if (isZeroDelta(delta)) return failure('rejected', 'Enter a distance to move.');
  const plans = plansFor(doc, selection, delta, env);
  const steps: MoveStep[] = [];
  for (const plan of plans) {
    if (!plan.ok) return plan;
    steps.push(plan.step);
  }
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
  return { ok: true, featureIds, label };
}
