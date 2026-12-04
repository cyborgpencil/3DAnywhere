import type { Vec3Mm } from '@3da/core';
import { applyMoveDelta, planeToWorldDelta, sketchPlane } from '../../../features/move/src/index';
import { applyMoveDelta as applyGizmoMoveDelta } from '../model/moveAdapter';
import type { AppRuntime } from '../runtime';
import type { MoveDraft } from './useMoveDraft';

export { applyMoveDelta, applyGizmoMoveDelta };

/** The typed distance as a world vector: sketch-plane X / Y inside a sketch, X / Y / Z outside. */
export function draftToWorldDelta(runtime: AppRuntime, draft: MoveDraft): Vec3Mm {
  const doc = runtime.store.getDocument();
  const plane = doc.activeSketchId === null ? null : sketchPlane(doc, doc.activeSketchId);
  return plane === null ? draft : planeToWorldDelta(plane, { x: draft.x, y: draft.y });
}
