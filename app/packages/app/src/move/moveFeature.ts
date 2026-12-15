import type { ProjectDocument, Vec3Mm } from '@3da/core';
import {
  applyMoveDelta,
  applyMoveEdit,
  buildUnlockMoveBlockersCommands,
  findMoveAnchoringBlockerIds,
  planeToWorldDelta,
  previewMove,
  sketchPlane,
} from '../../../features/move/src/index';
import { applyMoveDelta as applyGizmoMoveDelta, applyMoveDeltaResult } from '../model/moveAdapter';
import type { AppRuntime } from '../runtime';
import type { MoveDraft } from './useMoveDraft';

export {
  applyMoveDelta,
  applyMoveDeltaResult,
  applyMoveEdit,
  applyGizmoMoveDelta,
  buildUnlockMoveBlockersCommands,
  findMoveAnchoringBlockerIds,
  previewMove,
};

/**
 * Pure document version of `draftToWorldDelta`. Inside an active sketch with locked plane,
 * uses sketch X / Y; when `unlockPlane` is true, adds `plane.normal * draft.z`.
 */
export function draftToWorldDeltaForDoc(
  doc: ProjectDocument,
  draft: MoveDraft,
  unlockPlane = false,
): Vec3Mm {
  const plane = doc.activeSketchId === null ? null : sketchPlane(doc, doc.activeSketchId);
  if (plane === null) return { x: draft.x, y: draft.y, z: draft.z };
  const inPlane = planeToWorldDelta(plane, { x: draft.x, y: draft.y });
  if (!unlockPlane || Math.abs(draft.z) < 1e-12) return inPlane;
  const nLen = Math.hypot(plane.normal.x, plane.normal.y, plane.normal.z) || 1;
  return {
    x: inPlane.x + (plane.normal.x / nLen) * draft.z,
    y: inPlane.y + (plane.normal.y / nLen) * draft.z,
    z: inPlane.z + (plane.normal.z / nLen) * draft.z,
  };
}

/** The typed distance as a world vector: sketch-plane X / Y inside a sketch, or 3D when unlocked/in Part. */
export function draftToWorldDelta(
  runtime: AppRuntime,
  draft: MoveDraft,
  unlockPlane = false,
): Vec3Mm {
  return draftToWorldDeltaForDoc(runtime.store.getDocument(), draft, unlockPlane);
}
