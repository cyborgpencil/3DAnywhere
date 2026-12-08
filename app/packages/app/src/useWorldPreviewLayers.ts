import { useMemo, useSyncExternalStore } from 'react';
import type { ProjectDocument } from '@3da/core';
import type { MovePreview } from '../../features/move/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { buildWorldImageQuads } from './images/imageProjection';
import {
  getImageEntriesSnapshot,
  getPreviewImageOverride,
  subscribeImagePreview,
  subscribeImages,
} from './images/imageRegistry';
import {
  buildMovedPlanePreviews,
  buildMovedSketchPreviewLinework,
  buildWorldSketchModel,
  type WorldSketchHighlight,
} from './worldSketchBuilder';

/** Memoized 3D preview layers for idle sketch drag, Move previews, and placed project images. */
export function useMovePreviewLayers(
  doc: ProjectDocument,
  idleDrag: IdleNodeSnapshot['dragState'] | undefined,
  movePreview: MovePreview | null | undefined,
  highlight?: WorldSketchHighlight,
) {
  const moveEnt = movePreview?.entities;
  const model = useMemo(
    () =>
      buildWorldSketchModel(
        doc,
        idleDrag,
        moveEnt ? { sketchId: moveEnt.sketchId, positions: moveEnt.positions } : null,
        highlight,
      ),
    [doc, idleDrag, moveEnt, highlight],
  );
  const movedSketches = useMemo(
    () =>
      movePreview?.sketches.length
        ? buildMovedSketchPreviewLinework(doc, movePreview.sketches)
        : null,
    [doc, movePreview?.sketches],
  );
  const previewPlanes = useMemo(
    () =>
      movePreview?.planes.length ? buildMovedPlanePreviews(doc, movePreview.planes) : undefined,
    [doc, movePreview?.planes],
  );
  return { model, movedSketches, previewPlanes };
}

/** Subscribes to registered project image bitmaps and live placement preview transforms. */
export function useWorldImages(doc: ProjectDocument) {
  const imageEntries = useSyncExternalStore(subscribeImages, getImageEntriesSnapshot);
  const previewOverride = useSyncExternalStore(subscribeImagePreview, getPreviewImageOverride);
  return useMemo(
    () => buildWorldImageQuads(doc, imageEntries, previewOverride),
    [doc, imageEntries, previewOverride],
  );
}
