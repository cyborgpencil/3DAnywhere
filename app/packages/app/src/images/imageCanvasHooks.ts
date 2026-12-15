import { useCallback, useMemo, type Dispatch, type SetStateAction } from 'react';
import {
  updateImageCommand,
  type CameraState,
  type NodeId,
  type PlaneSource,
  type Point2D,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { OpenMenuKind } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import type { CustomNumberPadBridge } from '../useSketchNumberPad';
import { getLoadedWorldView, loadWorldView } from '../world/worldViewLoader';
import { IMAGE_HOST_ADAPTERS, projectScreenToPlane } from './imageHostAdapters';
import { createProjectImageNumberPadBridge } from './imageNumberPad';
import { setPreviewImageOverride } from './imageRegistry';
import {
  pickFaceForPlaceDraft,
  type PlaceImageDraft,
  type ScaleImageDraft,
} from './imageSessionHelpers';
import { loadProjectImagesFeature, type ProjectImagesFeatureModule } from './projectImagesLoader';

export type ProjectImageSessionsDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly built: RebuildResult | null;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerSelectedId: NodeId | null;
  readonly showToast: ShowToast;
  readonly onBeforeOpen: () => void;
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly clearSelection?: (() => void) | undefined;
};

export function usePlaceMutators(
  deps: ProjectImageSessionsDeps,
  mod: ProjectImagesFeatureModule | null,
  placeDraft: PlaceImageDraft | null,
  setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>,
) {
  const selectPlaneSource = useCallback(
    (source: PlaneSource) => {
      if (!mod) return;
      setPlaceDraft((cur) => {
        if (!cur) return cur;
        const placement = mod.resolvePlacementFromSource({
          doc: deps.doc,
          built: deps.built,
          solids: deps.solids,
          source,
          offsetMm: cur.placement.offsetMm,
          rotationDeg: cur.placement.rotationDeg,
          current: cur.placement,
          adapters: IMAGE_HOST_ADAPTERS,
        });
        return {
          ...cur,
          placement,
          pickingFace: false,
          selectedFaceLabel: source.kind === 'face' ? cur.selectedFaceLabel : null,
        };
      });
    },
    [deps.built, deps.doc, deps.solids, mod, setPlaceDraft],
  );

  const startPickFace = useCallback(() => {
    if (!mod || !placeDraft) return;
    if (deps.selectedSolids.length > 0) {
      const res = pickFaceForPlaceDraft({
        mod,
        doc: deps.doc,
        built: deps.built,
        solids: deps.solids,
        selectedSolids: deps.selectedSolids,
        draft: placeDraft,
      });
      if ('nextDraft' in res) {
        setPlaceDraft(res.nextDraft);
        deps.showToast(`Placed on ${res.label}`);
        return;
      }
      deps.showToast(res.reason, 'warn');
    }
    setPlaceDraft((cur) => (cur ? { ...cur, pickingFace: true } : cur));
  }, [deps, mod, placeDraft, setPlaceDraft]);

  return { selectPlaneSource, startPickFace };
}

function usePlaceCanvasFacePicker(
  deps: ProjectImageSessionsDeps,
  mod: ProjectImagesFeatureModule | null,
  pickingFace: boolean,
  setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>,
): (pointPx: Point2D) => boolean {
  return useCallback(
    (pointPx: Point2D): boolean => {
      if (!pickingFace || !mod) return false;
      const runPick = (worldMod: NonNullable<ReturnType<typeof getLoadedWorldView>>): void => {
        const hit = worldMod.pickWorldSolid({
          camera: deps.runtime.store.getCamera(),
          viewport: deps.viewport,
          pointerPx: pointPx,
          solids: deps.solids,
          filters: { body: false, face: true, edge: false },
        });
        if (!hit || hit.kind !== 'face') {
          deps.showToast('Pick a planar face on a body', 'warn');
          return;
        }
        setPlaceDraft((cur) => {
          if (!cur) return cur;
          const res = pickFaceForPlaceDraft({
            mod,
            doc: deps.doc,
            built: deps.built,
            solids: deps.solids,
            selectedSolids: [hit],
            draft: cur,
          });
          if ('reason' in res) {
            deps.showToast(res.reason, 'warn');
            return cur;
          }
          deps.showToast(`Placed on ${res.label}`);
          return res.nextDraft;
        });
      };
      const loaded = getLoadedWorldView();
      if (loaded) runPick(loaded);
      else void loadWorldView().then(runPick, () => undefined);
      return true;
    },
    [deps, mod, pickingFace, setPlaceDraft],
  );
}

export function useImageCanvasHandlers(args: {
  readonly deps: ProjectImageSessionsDeps;
  readonly mod: ProjectImagesFeatureModule | null;
  readonly placeDraft: PlaceImageDraft | null;
  readonly scaleDraft: ScaleImageDraft | null;
  readonly setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>;
  readonly setScaleDraft: Dispatch<SetStateAction<ScaleImageDraft | null>>;
  readonly setHoverPlaneMm: Dispatch<SetStateAction<Vec2Mm | null>>;
}) {
  const { deps, mod, placeDraft, scaleDraft, setPlaceDraft, setScaleDraft, setHoverPlaneMm } = args;
  const pickFaceOnCanvas = usePlaceCanvasFacePicker(
    deps,
    mod,
    Boolean(placeDraft?.pickingFace),
    setPlaceDraft,
  );

  const onCanvasTap = useCallback(
    (pointPx: Point2D): boolean => {
      if (pickFaceOnCanvas(pointPx)) return true;
      if (!scaleDraft || !mod) return false;
      const node = deps.doc.nodes[scaleDraft.imageId];
      if (node?.kind !== 'image') return false;
      const planeMm = mod.screenPointToImagePlane(
        node,
        pointPx,
        deps.runtime.store.getCamera(),
        deps.viewport,
        projectScreenToPlane,
      );
      if (!planeMm) return false;
      const picked = mod.planePointToImagePixel(node, planeMm);
      setScaleDraft((cur) => {
        if (!cur) return cur;
        if (!cur.point1 || cur.point2 !== null) {
          return { ...cur, point1: picked, point2: null };
        }
        return { ...cur, point2: picked };
      });
      setHoverPlaneMm(null);
      return true;
    },
    [
      deps.doc.nodes,
      deps.runtime,
      deps.viewport,
      mod,
      pickFaceOnCanvas,
      scaleDraft,
      setHoverPlaneMm,
      setScaleDraft,
    ],
  );

  const onCanvasHover = useCallback(
    (pointPx: Point2D): void => {
      if (!scaleDraft || !scaleDraft.point1 || scaleDraft.point2 || !mod) {
        setHoverPlaneMm(null);
        return;
      }
      const node = deps.doc.nodes[scaleDraft.imageId];
      if (node?.kind !== 'image') return;
      setHoverPlaneMm(
        mod.screenPointToImagePlane(
          node,
          pointPx,
          deps.runtime.store.getCamera(),
          deps.viewport,
          projectScreenToPlane,
        ),
      );
    },
    [deps.doc.nodes, deps.runtime, deps.viewport, mod, scaleDraft, setHoverPlaneMm],
  );

  const onCanvasHoverEnd = useCallback((): void => {
    setHoverPlaneMm(null);
  }, [setHoverPlaneMm]);

  return { onCanvasTap, onCanvasHover, onCanvasHoverEnd };
}

export function useImageOpeners(args: {
  readonly deps: ProjectImageSessionsDeps;
  readonly setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>;
  readonly setScaleDraft: Dispatch<SetStateAction<ScaleImageDraft | null>>;
  readonly setHoverPlaneMm: Dispatch<SetStateAction<Vec2Mm | null>>;
}) {
  const { deps, setPlaceDraft, setScaleDraft, setHoverPlaneMm } = args;

  const openPlace = useCallback(
    (imageId: NodeId, focusOpacity = false) => {
      const node = deps.runtime.store.getDocument().nodes[imageId];
      if (node?.kind !== 'image') return;
      if (node.locked) {
        deps.showToast('Unlock image first', 'warn');
        return;
      }
      deps.onBeforeOpen();
      setScaleDraft(null);
      setHoverPlaneMm(null);
      deps.setOpenMenu('none');
      void loadProjectImagesFeature().catch(() => undefined);
      setPlaceDraft({
        imageId,
        placement: node.placement,
        opacity: node.opacity,
        locked: node.locked,
        pickingFace: false,
        selectedFaceLabel: null,
        focusOpacity,
      });
    },
    [deps, setHoverPlaneMm, setPlaceDraft, setScaleDraft],
  );

  const openScale = useCallback(
    (imageId: NodeId) => {
      const node = deps.runtime.store.getDocument().nodes[imageId];
      if (node?.kind !== 'image') return;
      if (node.locked) {
        deps.showToast('Unlock image first', 'warn');
        return;
      }
      deps.onBeforeOpen();
      setPlaceDraft(null);
      setPreviewImageOverride(null);
      setHoverPlaneMm(null);
      deps.setOpenMenu('none');
      void loadProjectImagesFeature().catch(() => undefined);
      setScaleDraft({ imageId, point1: null, point2: null, distanceMm: 100 });
    },
    [deps, setHoverPlaneMm, setPlaceDraft, setScaleDraft],
  );

  const goToImage = useCallback(
    (imageId: NodeId) => {
      const node = deps.runtime.store.getDocument().nodes[imageId];
      if (node?.kind !== 'image') return;
      void loadProjectImagesFeature().then(
        (loaded) => {
          deps.runtime.setLockedFace(null);
          deps.runtime.store.setCamera(
            loaded.computeLookAtImageCamera(
              deps.runtime.store.getCamera(),
              node,
              deps.viewport,
              IMAGE_HOST_ADAPTERS,
            ),
          );
        },
        () => undefined,
      );
    },
    [deps.runtime, deps.viewport],
  );

  return { openPlace, openScale, goToImage };
}

function useCommitImageAction(args: {
  readonly deps: ProjectImageSessionsDeps;
  readonly mod: ProjectImagesFeatureModule | null;
  readonly placeRef: { current: PlaceImageDraft | null };
  readonly scaleRef: { current: ScaleImageDraft | null };
  readonly setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>;
  readonly setScaleDraft: Dispatch<SetStateAction<ScaleImageDraft | null>>;
  readonly setHoverPlaneMm: Dispatch<SetStateAction<Vec2Mm | null>>;
}): () => boolean {
  const { deps, mod, placeRef, scaleRef, setPlaceDraft, setScaleDraft, setHoverPlaneMm } = args;
  return useCallback((): boolean => {
    const curPlace = placeRef.current;
    if (curPlace) {
      deps.runtime.store.dispatch(
        updateImageCommand(curPlace.imageId, {
          placement: curPlace.placement,
          opacity: curPlace.opacity,
          locked: curPlace.locked,
        }),
      );
      setPlaceDraft(null);
      setPreviewImageOverride(null);
      deps.clearSelection?.();
      deps.showToast('Updated image placement');
      return true;
    }
    const curScale = scaleRef.current;
    if (curScale && mod) {
      const node = deps.runtime.store.getDocument().nodes[curScale.imageId];
      if (node?.kind !== 'image') return false;
      const comp = mod.computeTwoPointScale(
        node,
        curScale.point1,
        curScale.point2,
        curScale.distanceMm,
      );
      if (!comp) return false;
      deps.runtime.store.dispatch(
        updateImageCommand(curScale.imageId, { mmPerPixel: comp.mmPerPixel }),
      );
      setScaleDraft(null);
      setHoverPlaneMm(null);
      deps.clearSelection?.();
      deps.showToast('Scaled image');
      return true;
    }
    return false;
  }, [deps, mod, placeRef, scaleRef, setHoverPlaneMm, setPlaceDraft, setScaleDraft]);
}

export function useImageBridgeAndCommit(args: {
  readonly deps: ProjectImageSessionsDeps;
  readonly mod: ProjectImagesFeatureModule | null;
  readonly placeRef: { current: PlaceImageDraft | null };
  readonly scaleRef: { current: ScaleImageDraft | null };
  readonly setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>;
  readonly setScaleDraft: Dispatch<SetStateAction<ScaleImageDraft | null>>;
  readonly setHoverPlaneMm: Dispatch<SetStateAction<Vec2Mm | null>>;
}): {
  readonly cancel: () => boolean;
  readonly applyActive: () => boolean;
  readonly bridge: CustomNumberPadBridge;
} {
  const { deps, placeRef, scaleRef, setPlaceDraft, setScaleDraft, setHoverPlaneMm } = args;

  const cancel = useCallback((): boolean => {
    const wasOpen = placeRef.current !== null || scaleRef.current !== null;
    setPlaceDraft(null);
    setScaleDraft(null);
    setHoverPlaneMm(null);
    setPreviewImageOverride(null);
    return wasOpen;
  }, [placeRef, scaleRef, setHoverPlaneMm, setPlaceDraft, setScaleDraft]);

  const applyActive = useCommitImageAction(args);

  const bridge = useMemo(
    () =>
      createProjectImageNumberPadBridge({
        isPlaceOpen: () => placeRef.current !== null,
        isScaleOpen: () => scaleRef.current !== null,
        getOffsetMm: () => placeRef.current?.placement.offsetMm ?? 0,
        getScaleDistanceMm: () => scaleRef.current?.distanceMm ?? 100,
        getUnits: () => deps.runtime.store.getDocument().units,
        setOffsetMm: (offsetMm) => {
          setPlaceDraft((cur) =>
            cur ? { ...cur, placement: { ...cur.placement, offsetMm } } : cur,
          );
        },
        setScaleDistanceMm: (distanceMm) => {
          setScaleDraft((cur) => (cur ? { ...cur, distanceMm } : cur));
        },
      }),
    [deps.runtime, placeRef, scaleRef, setPlaceDraft, setScaleDraft],
  );

  return { cancel, applyActive, bridge };
}
