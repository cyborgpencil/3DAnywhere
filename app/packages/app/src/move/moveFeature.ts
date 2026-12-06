import type { ProjectDocument, Vec3Mm } from '@3da/core';
import {
  applyMoveDelta,
  planeToWorldDelta,
  previewMove,
  sketchPlane,
} from '../../../features/move/src/index';
import { applyMoveDelta as applyGizmoMoveDelta } from '../model/moveAdapter';
import type { AppRuntime } from '../runtime';
import type { MoveDraft } from './useMoveDraft';

export { applyMoveDelta, applyGizmoMoveDelta, previewMove };

/** Pure document version of `draftToWorldDelta`. */
export function draftToWorldDeltaForDoc(doc: ProjectDocument, draft: MoveDraft): Vec3Mm {
  const plane = doc.activeSketchId === null ? null : sketchPlane(doc, doc.activeSketchId);
  return plane === null ? draft : planeToWorldDelta(plane, { x: draft.x, y: draft.y });
}

/** The typed distance as a world vector: sketch-plane X / Y inside a sketch, X / Y / Z outside. */
export function draftToWorldDelta(runtime: AppRuntime, draft: MoveDraft): Vec3Mm {
  return draftToWorldDeltaForDoc(runtime.store.getDocument(), draft);
}
