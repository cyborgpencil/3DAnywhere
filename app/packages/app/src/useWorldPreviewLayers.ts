import { useMemo, useSyncExternalStore } from 'react';
import type { NodeId, ProjectDocument } from '@3da/core';
import type { ModelSelectionRef } from '@3da/render';
import { getDrawLayersUiSnapshot, subscribeDrawLayersUi } from './draw/drawLayersState';
import { buildWorldArtboards } from './draw/drawArtboardBuilder';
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
export function useWorldImages(
  doc: ProjectDocument,
  selectedImageIds?: readonly NodeId[],
  activeImageId?: NodeId | null,
  ghostOutlineImageIds?: readonly NodeId[],
) {
  const imageEntries = useSyncExternalStore(subscribeImages, getImageEntriesSnapshot);
  const previewOverride = useSyncExternalStore(subscribeImagePreview, getPreviewImageOverride);
  const selectedIds = useMemo(
    () => (selectedImageIds && selectedImageIds.length > 0 ? new Set(selectedImageIds) : undefined),
    [selectedImageIds],
  );
  const ghostIds = useMemo(
    () =>
      ghostOutlineImageIds && ghostOutlineImageIds.length > 0
        ? new Set(ghostOutlineImageIds)
        : undefined,
    [ghostOutlineImageIds],
  );
  return useMemo(
    () =>
      buildWorldImageQuads(doc, imageEntries, previewOverride, {
        selectedIds,
        activeId: activeImageId,
        ghostIds,
      }),
    [activeImageId, doc, ghostIds, imageEntries, previewOverride, selectedIds],
  );
}

/** Subscribes to active SVG Document state and builds 3D retained artboard visuals. */
export function useWorldArtboards(doc: ProjectDocument) {
  const drawUi = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);
  return useMemo(
    () => buildWorldArtboards(doc, drawUi.activeDocumentId),
    [doc, drawUi.activeDocumentId],
  );
}

/** Collects selected sketch node ids from mixed model selection references. */
export function collectSelectedSketchIds(
  selectedSolids: readonly ModelSelectionRef[] | undefined,
): NodeId[] {
  return (selectedSolids ?? [])
    .filter((ref) => ref.kind === 'sketch' && ref.sketchId !== undefined)
    .map((ref) => ref.sketchId as NodeId);
}

/** Computes unified accessibility selection count across viewport, outliner, and sketch highlights. */
export function computeUnifiedA11ySelectionCount(
  args: {
    readonly outlinerSelectedNodeId?: NodeId | null | undefined;
    readonly outlinerSelectedNodeIds?: readonly NodeId[] | undefined;
    readonly sketchHighlight?: { readonly selectedIds: readonly unknown[] } | undefined;
  },
  selectedSolids: readonly ModelSelectionRef[] | undefined,
): number {
  const solidCount = selectedSolids?.length ?? 0;
  const outlinerCount =
    args.outlinerSelectedNodeIds?.length ?? (args.outlinerSelectedNodeId ? 1 : 0);
  const sketchCount = args.sketchHighlight?.selectedIds.length ?? 0;
  return Math.max(solidCount, outlinerCount, sketchCount);
}
