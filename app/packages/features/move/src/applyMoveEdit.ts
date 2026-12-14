import {
  getComponentNode,
  isIdentityScale,
  isZeroVec3Deg,
  updateMoveFeatureCommand,
  type MoveFeature,
  type NodeId,
  type ProjectDocument,
  type Vec3,
  type Vec3Mm,
} from '@3da/core';
import { solveEntityMove } from './entityMove';
import { isZeroDelta, sketchPlane } from './geometry';
import { planPlaneMove, planSketchMove, planSolidMove } from './planners';
import { failure, type MoveEnv, type MoveOptions, type MoveResult } from './types';

function vec3Equal(a: Vec3Mm, b: Vec3Mm): boolean {
  return Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.z - b.z) < 1e-9;
}

function rotEqual(a: Vec3 | undefined, b: Vec3 | undefined): boolean {
  const ax = a?.x ?? 0;
  const ay = a?.y ?? 0;
  const az = a?.z ?? 0;
  const bx = b?.x ?? 0;
  const by = b?.y ?? 0;
  const bz = b?.z ?? 0;
  return Math.abs(ax - bx) < 1e-9 && Math.abs(ay - by) < 1e-9 && Math.abs(az - bz) < 1e-9;
}

function scaleEqual(a: Vec3 | undefined, b: Vec3 | undefined): boolean {
  const ax = a?.x ?? 1;
  const ay = a?.y ?? 1;
  const az = a?.z ?? 1;
  const bx = b?.x ?? 1;
  const by = b?.y ?? 1;
  const bz = b?.z ?? 1;
  return Math.abs(ax - bx) < 1e-6 && Math.abs(ay - by) < 1e-6 && Math.abs(az - bz) < 1e-6;
}

function pivotEqual(a: Vec3Mm | undefined, b: Vec3Mm | undefined): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.z - b.z) < 1e-6;
}

function subVec3(a: Vec3Mm, b: Vec3Mm): Vec3Mm {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function subRot(a: Vec3 | undefined, b: Vec3 | undefined): Vec3 {
  return {
    x: (a?.x ?? 0) - (b?.x ?? 0),
    y: (a?.y ?? 0) - (b?.y ?? 0),
    z: (a?.z ?? 0) - (b?.z ?? 0),
  };
}

function editEntityMove(
  doc: ProjectDocument,
  feature: MoveFeature,
  nextDelta: Vec3Mm,
  env: MoveEnv,
): MoveResult {
  if (!feature.sketchId) return failure('missing', 'That sketch is no longer in the model.');
  const sketch = doc.nodes[feature.sketchId];
  const plane = sketchPlane(doc, feature.sketchId);
  if (sketch?.kind !== 'sketch' || plane === null) {
    return failure('missing', 'That sketch is no longer in the model.');
  }
  if (sketch.locked) return failure('locked', `${sketch.name} is locked.`);
  const present = feature.targetIds.filter((id) => sketch.entities[id] !== undefined);
  if (present.length === 0)
    return failure('missing', 'Those entities are no longer in the sketch.');
  if (present.some((id) => sketch.entities[id]?.reference === true)) {
    return failure('locked', 'Reference geometry is locked and cannot be moved.');
  }
  const diffLocal = { x: nextDelta.x - feature.deltaMm.x, y: nextDelta.y - feature.deltaMm.y };
  const solved = solveEntityMove(sketch, present, diffLocal, env.solver);
  if (!solved.ok) {
    return failure('blocked', 'A locked dimension or constraint holds this.', {
      sketchId: feature.sketchId,
      blockerIds: solved.blockerIds,
    });
  }
  const label = `Update ${feature.name}`;
  const ok = env.store.dispatchBatch(label, [
    ...solved.commands,
    updateMoveFeatureCommand(doc.activeComponentId, feature.id, { deltaMm: nextDelta }),
  ]);
  return ok
    ? {
        ok: true,
        featureIds: [feature.id],
        label,
        ...(solved.note ? { note: solved.note } : {}),
      }
    : failure('rejected', 'The move could not be updated.');
}

function editSketchOrPlaneMove(
  doc: ProjectDocument,
  feature: MoveFeature,
  nextDelta: Vec3Mm,
  nextRot: Vec3 | undefined,
  env: MoveEnv,
  options?: MoveOptions,
): MoveResult {
  const diff = subVec3(nextDelta, feature.deltaMm);
  if (feature.targetKind === 'plane') {
    const plan = planPlaneMove(doc, feature.targetIds, diff, options);
    if (!plan.ok) return plan;
    const label = `Update ${feature.name}`;
    const ok = env.store.dispatchBatch(label, [
      ...plan.step.commands,
      updateMoveFeatureCommand(doc.activeComponentId, feature.id, { deltaMm: nextDelta }),
    ]);
    return ok
      ? { ok: true, featureIds: [feature.id], label }
      : failure('rejected', 'The move could not be updated.');
  }
  const diffRot = subRot(nextRot, feature.rotationDeg);
  const plan = planSketchMove(doc, feature.targetIds, diff, env.nextId, {
    unlockPlane: options?.unlockPlane,
    ...(options?.resolvedPlaneFrames ? { resolvedPlaneFrames: options.resolvedPlaneFrames } : {}),
    ...(isZeroVec3Deg(diffRot) ? {} : { rotationDeg: diffRot }),
  });
  if (!plan.ok) return plan;
  const label = `Update ${feature.name}`;
  const ok = env.store.dispatchBatch(label, [
    ...plan.step.commands,
    updateMoveFeatureCommand(doc.activeComponentId, feature.id, {
      deltaMm: nextDelta,
      rotationDeg: nextRot,
    }),
  ]);
  return ok
    ? { ok: true, featureIds: [feature.id], label }
    : failure('rejected', 'The move could not be updated.');
}

/**
 * Updates an existing Move timeline feature in place in ONE undoable step:
 * solid Moves update their timeline delta/rotation for kernel replay; sketch, plane, and entity
 * Moves apply the incremental delta to the document nodes/points and record the new total.
 */
export function applyMoveEdit(
  featureId: NodeId,
  nextDelta: Vec3Mm,
  env: MoveEnv,
  options?: MoveOptions,
): MoveResult {
  const doc = env.store.getDocument();
  const comp = getComponentNode(doc, doc.activeComponentId);
  const feature = comp?.features.find((f) => f.id === featureId);
  if (feature?.kind !== 'move') {
    return failure('missing', 'That Move feature is no longer in the model.');
  }
  const normalizedDelta: Vec3Mm =
    feature.targetKind === 'entity' ? { x: nextDelta.x, y: nextDelta.y, z: 0 } : nextDelta;
  const rawRot = options?.rotationDeg;
  const normalizedRot =
    feature.targetKind === 'entity' || feature.targetKind === 'plane'
      ? undefined
      : rawRot && !isZeroVec3Deg(rawRot)
        ? rawRot
        : undefined;
  const rawScale = options?.scale;
  const normalizedScale =
    feature.targetKind === 'solid' && rawScale && !isIdentityScale(rawScale) ? rawScale : undefined;
  const normalizedPivot =
    feature.targetKind === 'solid'
      ? options && 'pivotMm' in options
        ? (options.pivotMm ?? undefined)
        : feature.pivotMm
      : undefined;
  if (isZeroDelta(normalizedDelta) && !normalizedRot && !normalizedScale) {
    return failure('rejected', 'Enter a transform value first.');
  }
  if (
    vec3Equal(normalizedDelta, feature.deltaMm) &&
    rotEqual(normalizedRot, feature.rotationDeg) &&
    scaleEqual(normalizedScale, feature.scale) &&
    pivotEqual(normalizedPivot, feature.pivotMm)
  ) {
    return { ok: true, featureIds: [featureId], label: feature.name };
  }
  if (feature.targetKind === 'solid') {
    const plan = planSolidMove(
      doc,
      feature.targetIds,
      normalizedDelta,
      normalizedRot,
      normalizedScale,
      normalizedPivot,
    );
    if (!plan.ok) return plan;
    const ok = env.store.dispatch(
      updateMoveFeatureCommand(doc.activeComponentId, featureId, {
        deltaMm: normalizedDelta,
        rotationDeg: normalizedRot,
        scale: normalizedScale,
        pivotMm: normalizedPivot ?? null,
      }),
    );
    return ok
      ? { ok: true, featureIds: [featureId], label: `Update ${feature.name}` }
      : failure('rejected', 'The move could not be updated.');
  }
  if (feature.targetKind === 'entity') {
    return editEntityMove(doc, feature, normalizedDelta, env);
  }
  return editSketchOrPlaneMove(doc, feature, normalizedDelta, normalizedRot, env, options);
}
