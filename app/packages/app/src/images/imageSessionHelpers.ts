import { createElement, useEffect, useState, type ReactElement } from 'react';
import {
  getImageNodes,
  updateImageCommand,
  type CameraState,
  type ImageNode,
  type ImagePlacement,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type {
  PLACE_IMAGE_OFFSET_KEY,
  SCALE_IMAGE_DISTANCE_KEY,
  ScaleImagePoint,
} from '../../../features/project-images/src/index';
import type { AppRuntime } from '../runtime';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { IMAGE_HOST_ADAPTERS, projectPlaneToScreen } from './imageHostAdapters';
import { getImageEntriesSnapshot } from './imageRegistry';
import {
  getLoadedProjectImagesFeature,
  loadProjectImagesFeature,
  type ProjectImagesFeatureModule,
} from './projectImagesLoader';

export type PlaceImageDraft = {
  readonly imageId: NodeId;
  readonly placement: ImagePlacement;
  readonly opacity: number;
  readonly locked: boolean;
  readonly pickingFace: boolean;
  readonly selectedFaceLabel: string | null;
  readonly focusOpacity: boolean;
};

export type ScaleImageDraft = {
  readonly imageId: NodeId;
  readonly point1: ScaleImagePoint | null;
  readonly point2: ScaleImagePoint | null;
  readonly distanceMm: number;
};

/** Loads `projectImagesFeature` once any image node exists or a Place/Scale session opens. */
export function useProjectImagesModule(
  hasImagesOrOpen: boolean,
): ProjectImagesFeatureModule | null {
  const [mod, setMod] = useState<ProjectImagesFeatureModule | null>(() =>
    getLoadedProjectImagesFeature(),
  );
  useEffect(() => {
    if (mod || !hasImagesOrOpen) return;
    let alive = true;
    void loadProjectImagesFeature().then(
      (loaded) => {
        if (alive) setMod(loaded);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [hasImagesOrOpen, mod]);
  return mod;
}

/** Keeps face- and offset-hosted images synced with rebuilt geometry (`Fixed placement` fallback). */
export function useImageFaceSync(
  runtime: AppRuntime,
  doc: ProjectDocument,
  built: RebuildResult | null,
  builtMeshes: readonly WorldSolidMesh[],
  mod: ProjectImagesFeatureModule | null,
): void {
  useEffect(() => {
    if (!mod) return;
    const hosted = getImageNodes(doc).some((img) => img.placement.planeSource.kind !== 'base');
    if (!hosted) return;
    const updates = mod.syncDocumentFaceImages(doc, built, builtMeshes, IMAGE_HOST_ADAPTERS);
    for (const item of updates) {
      runtime.store.dispatch(updateImageCommand(item.imageId, { placement: item.placement }));
    }
  }, [built, builtMeshes, doc, mod, runtime]);
}

/** Picks the best unlocked target image (`selectedId`, else first unlocked image in doc). */
export function resolveDefaultPlaceImageId(
  doc: ProjectDocument,
  selectedId: NodeId | null,
): NodeId | null {
  if (selectedId) {
    const selected = doc.nodes[selectedId];
    if (selected?.kind === 'image' && !selected.locked) return selected.id;
  }
  const firstUnlocked = getImageNodes(doc).find((img) => !img.locked);
  return firstUnlocked?.id ?? null;
}

/** Builds a PlaceImageNode preview object combining live draft edits over the stored node. */
export function buildPlacePreviewNode(node: ImageNode, draft: PlaceImageDraft): ImageNode {
  return {
    ...node,
    visible: true,
    placement: draft.placement,
    opacity: draft.opacity,
    locked: draft.locked,
  };
}

export function renderPlacePanelElement(deps: {
  readonly mod: ProjectImagesFeatureModule;
  readonly doc: ProjectDocument;
  readonly draft: PlaceImageDraft;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean;
  readonly canApply: boolean;
  readonly onSelectPlaneSource: (source: ImagePlacement['planeSource']) => void;
  readonly onStartPickFace: () => void;
  readonly onChangeOpacity: (opacity: number) => void;
  readonly onChangeLocked: (locked: boolean) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement | null {
  const { mod, doc, draft, pad } = deps;
  const node = doc.nodes[draft.imageId];
  if (node?.kind !== 'image') return null;
  const previewNode = buildPlacePreviewNode(node, draft);
  const entry = getImageEntriesSnapshot()[node.id];
  return createElement(mod.PlaceImagePanel, {
    doc,
    image: previewNode,
    thumbnailUrl: entry?.thumbnailUrl,
    offsetPlanes: mod.collectOffsetPlanes(doc),
    selectedFaceLabel: draft.selectedFaceLabel,
    pickingFace: draft.pickingFace,
    displayUnit: doc.units.displayUnit,
    displayPrecision: doc.units.precision,
    editingFieldKey: pad.padState?.fieldKey ?? null,
    editingBuffer: pad.padState?.buffer ?? '',
    showKeypadButton: deps.showKeypadButton,
    padVisible: pad.padVisible,
    focusOpacity: draft.focusOpacity,
    canApply: deps.canApply,
    formatFaceLabel: IMAGE_HOST_ADAPTERS.formatFaceRoleLabel,
    onSelectPlaneSource: deps.onSelectPlaneSource,
    onStartPickFace: deps.onStartPickFace,
    onChangeOpacity: deps.onChangeOpacity,
    onChangeLocked: deps.onChangeLocked,
    onOpenField: (key: typeof PLACE_IMAGE_OFFSET_KEY) => {
      pad.openField(key);
    },
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    onApply: deps.onApply,
    onCancel: deps.onCancel,
  });
}

export function renderScalePanelElement(deps: {
  readonly mod: ProjectImagesFeatureModule;
  readonly doc: ProjectDocument;
  readonly draft: ScaleImageDraft;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypadButton: boolean;
  readonly canApply: boolean;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement | null {
  const { mod, doc, draft, pad } = deps;
  const node = doc.nodes[draft.imageId];
  if (node?.kind !== 'image') return null;
  return createElement(mod.ScaleImagePanel, {
    image: node,
    point1: draft.point1,
    point2: draft.point2,
    distanceMm: draft.distanceMm,
    displayUnit: doc.units.displayUnit,
    displayPrecision: doc.units.precision,
    editingFieldKey: pad.padState?.fieldKey ?? null,
    editingBuffer: pad.padState?.buffer ?? '',
    showKeypadButton: deps.showKeypadButton,
    padVisible: pad.padVisible,
    canApply: deps.canApply,
    onOpenField: (key: typeof SCALE_IMAGE_DISTANCE_KEY) => {
      pad.openField(key);
    },
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    onApply: deps.onApply,
    onCancel: deps.onCancel,
  });
}

export function renderProjectImageCanvasOverlay(deps: {
  readonly mod: ProjectImagesFeatureModule | null;
  readonly doc: ProjectDocument;
  readonly placeDraft: PlaceImageDraft | null;
  readonly scaleDraft: ScaleImageDraft | null;
  readonly hoverPlaneMm: { readonly x: number; readonly y: number } | null;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement | null {
  const { mod, doc, placeDraft, scaleDraft, camera, viewport } = deps;
  if (!mod) return null;
  if (placeDraft) {
    const node = doc.nodes[placeDraft.imageId];
    if (node?.kind !== 'image') return null;
    return createElement(mod.PlaceImageOverlay, {
      doc,
      image: buildPlacePreviewNode(node, placeDraft),
      camera,
      viewport,
      projectToScreen: projectPlaneToScreen,
      formatFaceLabel: IMAGE_HOST_ADAPTERS.formatFaceRoleLabel,
    });
  }
  if (scaleDraft) {
    const node = doc.nodes[scaleDraft.imageId];
    if (node?.kind !== 'image') return null;
    return createElement(mod.ScaleImageOverlay, {
      image: node,
      point1: scaleDraft.point1,
      point2: scaleDraft.point2,
      hoverPlaneMm: deps.hoverPlaneMm,
      distanceMm: scaleDraft.distanceMm,
      displayUnit: doc.units.displayUnit,
      displayPrecision: doc.units.precision,
      camera,
      viewport,
      projectToScreen: projectPlaneToScreen,
    });
  }
  return null;
}

export function pickFaceForPlaceDraft(args: {
  readonly mod: ProjectImagesFeatureModule;
  readonly doc: ProjectDocument;
  readonly built: RebuildResult | null;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly draft: PlaceImageDraft;
}): { readonly nextDraft: PlaceImageDraft; readonly label: string } | { readonly reason: string } {
  const res = args.mod.pickFaceSourceForImage({
    doc: args.doc,
    built: args.built,
    solids: args.solids,
    selectedSolids: args.selectedSolids,
    offsetMm: args.draft.placement.offsetMm,
    rotationDeg: args.draft.placement.rotationDeg,
    adapters: IMAGE_HOST_ADAPTERS,
  });
  if (!res.ok) return { reason: res.reason };
  return {
    label: res.label,
    nextDraft: {
      ...args.draft,
      placement: res.placement,
      pickingFace: false,
      selectedFaceLabel: res.label,
    },
  };
}
