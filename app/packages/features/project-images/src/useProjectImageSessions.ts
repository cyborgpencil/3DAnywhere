import { useEffect, useState } from 'react';
import {
  getImageNodes,
  type Command,
  type FeatureHostContext,
  type ImageNode,
  type ImagePlacement,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ScaleImagePoint } from './imageScale';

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

/** Feature-owned lazy module & document-sync state for Project Images (`Place` / `Scale`). */
export function useProjectImageSessionState<TMod>(deps: {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly placeDraft: PlaceImageDraft | null;
  readonly scaleDraft: ScaleImageDraft | null;
  readonly getLoadedFeature: () => TMod | null;
  readonly loadFeature: () => Promise<TMod>;
  readonly syncFaceImages: (mod: TMod) => readonly Command[];
  readonly setPlaceDraft: (d: PlaceImageDraft | null) => void;
  readonly syncPreviewOverride: (node: ImageNode | null) => void;
}) {
  const {
    host,
    doc,
    placeDraft,
    scaleDraft,
    getLoadedFeature,
    loadFeature,
    syncFaceImages,
    setPlaceDraft,
    syncPreviewOverride,
  } = deps;
  const hasImagesOrOpen =
    getImageNodes(doc).length > 0 || placeDraft !== null || scaleDraft !== null;
  const [mod, setMod] = useState<TMod | null>(() => getLoadedFeature());

  useEffect(() => {
    if (mod || !hasImagesOrOpen) return;
    let alive = true;
    void loadFeature().then(
      (loaded) => {
        if (alive) setMod(loaded);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [hasImagesOrOpen, loadFeature, mod]);

  useEffect(() => {
    if (!mod) return;
    if (!getImageNodes(doc).some((img) => img.placement.planeSource.kind !== 'base')) return;
    for (const cmd of syncFaceImages(mod)) {
      host.document.store.dispatch(cmd);
    }
  }, [doc, host.document.store, mod, syncFaceImages]);

  useEffect(() => {
    if (!placeDraft) {
      syncPreviewOverride(null);
      return;
    }
    const node = doc.nodes[placeDraft.imageId];
    if (node?.kind !== 'image') {
      syncPreviewOverride(null);
      setPlaceDraft(null);
      return;
    }
    syncPreviewOverride(node);
  }, [doc.nodes, placeDraft, setPlaceDraft, syncPreviewOverride]);

  return mod;
}
