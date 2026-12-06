import {
  createElement,
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactElement,
  type ReactNode,
  type SetStateAction,
} from 'react';
import {
  getImageNodes,
  type ImagePlacement,
  type NodeId,
  type PlaneSource,
  type Point2D,
  type ProjectDocument,
  type Vec2Mm,
} from '@3da/core';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import { LazyModelSelectLayer } from '../panels/LazyPanels';
import type { CustomNumberPadBridge, useNumberPadControls } from '../useSketchNumberPad';
import {
  useImageBridgeAndCommit,
  useImageCanvasHandlers,
  useImageOpeners,
  usePlaceMutators,
  type ProjectImageSessionsDeps,
} from './imageCanvasHooks';
import { isProjectImagePadInvalid } from './imageNumberPad';
import { setPreviewImageOverride } from './imageRegistry';
import {
  buildPlacePreviewNode,
  renderPlacePanelElement,
  renderProjectImageCanvasOverlay,
  renderScalePanelElement,
  resolveDefaultPlaceImageId,
  useImageFaceSync,
  useProjectImagesModule,
  type PlaceImageDraft,
  type ScaleImageDraft,
} from './imageSessionHelpers';
import { registerImageSessionHandlers } from './imageUiBridge';
import type { ProjectImagesFeatureModule } from './projectImagesLoader';

export type { ProjectImageSessionsDeps } from './imageCanvasHooks';

export type ProjectImageSessions = {
  readonly placeDraft: PlaceImageDraft | null;
  readonly scaleDraft: ScaleImageDraft | null;
  readonly anyOpen: boolean;
  readonly canApply: boolean;
  readonly pickingCanvas: boolean;
  readonly scopeKey: string | null;
  readonly hint: string | null;
  readonly bridge: CustomNumberPadBridge;
  readonly openPlace: (imageId: NodeId, focusOpacity?: boolean) => void;
  readonly openScale: (imageId: NodeId) => void;
  readonly goToImage: (imageId: NodeId) => void;
  readonly updatePlaceDraft: (patch: Partial<PlaceImageDraft>) => void;
  readonly updateScaleDraft: (patch: Partial<ScaleImageDraft>) => void;
  readonly applyActive: () => boolean;
  readonly cancel: () => boolean;
  readonly onCanvasTap: (pointPx: Point2D) => boolean;
  readonly onCanvasHover: (pointPx: Point2D) => void;
  readonly onCanvasHoverEnd: () => void;
  readonly renderPanel: (
    pad: ReturnType<typeof useNumberPadControls>,
    showKeypad: boolean,
  ) => ReactElement | null;
  readonly renderOverlay: () => ReactElement | null;
};

function computeScaleReady(
  doc: ProjectDocument,
  draft: ScaleImageDraft | null,
  mod: ProjectImagesFeatureModule | null,
): boolean {
  if (!draft || !mod) return false;
  const node = doc.nodes[draft.imageId];
  if (node?.kind !== 'image') return false;
  return mod.computeTwoPointScale(node, draft.point1, draft.point2, draft.distanceMm) !== null;
}

function buildStatusHint(
  doc: ProjectDocument,
  mod: ProjectImagesFeatureModule | null,
  placeDraft: PlaceImageDraft | null,
  scaleDraft: ScaleImageDraft | null,
): string | null {
  if (placeDraft) {
    return placeDraft.pickingFace
      ? 'Place image · click a planar face in 3D · Esc cancels'
      : 'Place image · pick plane or planar face · Enter applies';
  }
  if (scaleDraft && mod) {
    const node = doc.nodes[scaleDraft.imageId];
    const comp =
      node?.kind === 'image'
        ? mod.computeTwoPointScale(
            node,
            scaleDraft.point1,
            scaleDraft.point2,
            scaleDraft.distanceMm,
          )
        : null;
    if (comp) {
      return `Scale image · ${mod.formatScaleRatioReadout(comp, doc.units.displayUnit)} · Enter applies`;
    }
    return scaleDraft.point1
      ? 'Scale image · click second point on image · Esc cancels'
      : 'Scale image · click first point on image · Esc cancels';
  }
  return null;
}

function usePlacePreviewSync(
  doc: ProjectDocument,
  placeDraft: PlaceImageDraft | null,
  setPlaceDraft: React.Dispatch<React.SetStateAction<PlaceImageDraft | null>>,
): void {
  useEffect(() => {
    if (!placeDraft) {
      setPreviewImageOverride(null);
      return;
    }
    const node = doc.nodes[placeDraft.imageId];
    if (node?.kind !== 'image') {
      setPreviewImageOverride(null);
      setPlaceDraft(null);
      return;
    }
    setPreviewImageOverride(buildPlacePreviewNode(node, placeDraft));
  }, [doc.nodes, placeDraft, setPlaceDraft]);
}

function useSessionRegistrySync(
  deps: ProjectImageSessionsDeps,
  openPlace: (imageId: NodeId, focusOpacity?: boolean) => void,
  openScale: (imageId: NodeId) => void,
  goToImage: (imageId: NodeId) => void,
): void {
  useEffect(
    () =>
      registerImageSessionHandlers({
        openPlace,
        openScale,
        goToImage,
        runPlaceCommand: () => {
          const id = resolveDefaultPlaceImageId(
            deps.runtime.store.getDocument(),
            deps.outlinerSelectedId,
          );
          if (!id) return false;
          openPlace(id);
          return true;
        },
      }),
    [deps.outlinerSelectedId, deps.runtime, goToImage, openPlace, openScale],
  );
}

function renderActiveImagePanel(args: {
  readonly mod: ProjectImagesFeatureModule | null;
  readonly doc: ProjectDocument;
  readonly placeDraft: PlaceImageDraft | null;
  readonly scaleDraft: ScaleImageDraft | null;
  readonly canScaleApply: boolean;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly showKeypad: boolean;
  readonly selectPlaneSource: (source: PlaneSource) => void;
  readonly startPickFace: () => void;
  readonly setPlaceDraft: React.Dispatch<React.SetStateAction<PlaceImageDraft | null>>;
  readonly applyActive: () => boolean;
  readonly cancel: () => boolean;
}): ReactElement | null {
  const { mod, doc, placeDraft, scaleDraft, pad, showKeypad } = args;
  if (!mod) return null;
  if (placeDraft) {
    return renderPlacePanelElement({
      mod,
      doc,
      draft: placeDraft,
      pad,
      showKeypadButton: showKeypad,
      canApply: !isProjectImagePadInvalid(pad.padState),
      onSelectPlaneSource: args.selectPlaneSource,
      onStartPickFace: args.startPickFace,
      onChangeOpacity: (opacity) => {
        args.setPlaceDraft((cur) => (cur ? { ...cur, opacity } : cur));
      },
      onChangeLocked: (locked) => {
        args.setPlaceDraft((cur) => (cur ? { ...cur, locked } : cur));
      },
      onApply: () => {
        pad.flushPad();
        args.applyActive();
      },
      onCancel: () => {
        pad.clearPad();
        args.cancel();
      },
    });
  }
  if (scaleDraft) {
    return renderScalePanelElement({
      mod,
      doc,
      draft: scaleDraft,
      pad,
      showKeypadButton: showKeypad,
      canApply: args.canScaleApply && !isProjectImagePadInvalid(pad.padState),
      onApply: () => {
        pad.flushPad();
        args.applyActive();
      },
      onCancel: () => {
        pad.clearPad();
        args.cancel();
      },
    });
  }
  return null;
}

function buildProjectImageSessionsResult(args: {
  deps: ProjectImageSessionsDeps;
  mod: ReturnType<typeof useProjectImagesModule>;
  placeDraft: PlaceImageDraft | null;
  scaleDraft: ScaleImageDraft | null;
  hoverPlaneMm: Vec2Mm | null;
  canScaleApply: boolean;
  bridge: ProjectImageSessions['bridge'];
  openPlace: ProjectImageSessions['openPlace'];
  openScale: ProjectImageSessions['openScale'];
  goToImage: ProjectImageSessions['goToImage'];
  updatePlaceDraft: ProjectImageSessions['updatePlaceDraft'];
  updateScaleDraft: ProjectImageSessions['updateScaleDraft'];
  applyActive: ProjectImageSessions['applyActive'];
  cancel: ProjectImageSessions['cancel'];
  selectPlaneSource: (source: PlaneSource) => void;
  startPickFace: () => void;
  setPlaceDraft: Dispatch<SetStateAction<PlaceImageDraft | null>>;
  canvas: ReturnType<typeof useImageCanvasHandlers>;
}): ProjectImageSessions {
  const { deps, mod, placeDraft, scaleDraft, canScaleApply } = args;
  return {
    placeDraft,
    scaleDraft,
    anyOpen: placeDraft !== null || scaleDraft !== null,
    canApply: placeDraft !== null || (scaleDraft !== null && canScaleApply),
    pickingCanvas: Boolean(scaleDraft !== null || placeDraft?.pickingFace),
    scopeKey: placeDraft
      ? `image-place:${placeDraft.imageId}`
      : scaleDraft
        ? `image-scale:${scaleDraft.imageId}`
        : null,
    hint: buildStatusHint(deps.doc, mod, placeDraft, scaleDraft),
    bridge: args.bridge,
    openPlace: args.openPlace,
    openScale: args.openScale,
    goToImage: args.goToImage,
    updatePlaceDraft: args.updatePlaceDraft,
    updateScaleDraft: args.updateScaleDraft,
    applyActive: args.applyActive,
    cancel: args.cancel,
    ...args.canvas,
    renderPanel: (pad, showKeypad) =>
      renderActiveImagePanel({
        mod,
        doc: deps.doc,
        placeDraft,
        scaleDraft,
        canScaleApply,
        pad,
        showKeypad,
        selectPlaneSource: args.selectPlaneSource,
        startPickFace: args.startPickFace,
        setPlaceDraft: args.setPlaceDraft,
        applyActive: args.applyActive,
        cancel: args.cancel,
      }),
    renderOverlay: () =>
      renderProjectImageCanvasOverlay({
        mod,
        doc: deps.doc,
        placeDraft,
        scaleDraft,
        hoverPlaneMm: args.hoverPlaneMm,
        camera: deps.camera,
        viewport: deps.viewport,
      }),
  };
}

/** Coordinates Place card, Two-point Scale tool, Go to image framing, and rebuild sync. */
export function useProjectImageSessions(deps: ProjectImageSessionsDeps): ProjectImageSessions {
  const [placeDraft, setPlaceDraft] = useState<PlaceImageDraft | null>(null);
  const [scaleDraft, setScaleDraft] = useState<ScaleImageDraft | null>(null);
  const [hoverPlaneMm, setHoverPlaneMm] = useState<Vec2Mm | null>(null);
  const placeRef = useRef<PlaceImageDraft | null>(null);
  const scaleRef = useRef<ScaleImageDraft | null>(null);
  placeRef.current = placeDraft;
  scaleRef.current = scaleDraft;

  const mod = useProjectImagesModule(
    getImageNodes(deps.doc).length > 0 || placeDraft !== null || scaleDraft !== null,
  );
  useImageFaceSync(deps.runtime, deps.doc, deps.built, deps.solids, mod);
  usePlacePreviewSync(deps.doc, placeDraft, setPlaceDraft);

  const { openPlace, openScale, goToImage } = useImageOpeners({
    deps,
    setPlaceDraft,
    setScaleDraft,
    setHoverPlaneMm,
  });
  useSessionRegistrySync(deps, openPlace, openScale, goToImage);

  const { cancel, applyActive, bridge } = useImageBridgeAndCommit({
    deps,
    mod,
    placeRef,
    scaleRef,
    setPlaceDraft,
    setScaleDraft,
    setHoverPlaneMm,
  });
  const { selectPlaneSource, startPickFace } = usePlaceMutators(
    deps,
    mod,
    placeDraft,
    setPlaceDraft,
  );
  const canvas = useImageCanvasHandlers({
    deps,
    mod,
    placeDraft,
    scaleDraft,
    setPlaceDraft,
    setScaleDraft,
    setHoverPlaneMm,
  });
  const canScaleApply = computeScaleReady(deps.doc, scaleDraft, mod);
  const updatePlaceDraft = useCallback((patch: Partial<PlaceImageDraft>) => {
    setPlaceDraft((cur) => (cur ? { ...cur, ...patch } : cur));
  }, []);
  const updateScaleDraft = useCallback((patch: Partial<ScaleImageDraft>) => {
    setScaleDraft((cur) => (cur ? { ...cur, ...patch } : cur));
  }, []);

  return buildProjectImageSessionsResult({
    deps,
    mod,
    placeDraft,
    scaleDraft,
    hoverPlaneMm,
    canScaleApply,
    bridge,
    openPlace,
    openScale,
    goToImage,
    updatePlaceDraft,
    updateScaleDraft,
    applyActive,
    cancel,
    selectPlaneSource,
    startPickFace,
    setPlaceDraft,
    canvas,
  });
}

/** Routes Part-mode canvas clicks into Place face-picking or Scale two-point picking when armed. */
export function withImageModelUi(
  modelUi: ModelWorkspace,
  sessions: ProjectImageSessions,
): ModelWorkspace {
  if (!sessions.anyOpen) return modelUi;
  return {
    ...modelUi,
    selectionBar: null,
    selectionBarVisible: false,
    renderSelectLayer: (options) =>
      sessions.pickingCanvas
        ? createElement(LazyModelSelectLayer, {
            enabled: true,
            multi: false,
            onHover: sessions.onCanvasHover,
            onHoverEnd: sessions.onCanvasHoverEnd,
            onTap: (pt: Point2D) => {
              sessions.onCanvasTap(pt);
            },
            onBox: () => undefined,
          })
        : modelUi.renderSelectLayer(options),
  };
}

/** Attaches Place/Scale panel and canvas overlay onto screen props cleanly across Sketch & Part mode. */
export function withProjectImagesScreenProps<
  T extends {
    readonly viewChrome: ReactNode;
    readonly canvasUnderlay?: ReactNode;
    readonly hint: string | null;
    readonly toolPanelOpen?: boolean | undefined;
  },
>(
  props: T,
  sessions: ProjectImageSessions,
  pad: ReturnType<typeof useNumberPadControls>,
  showKeypad: boolean,
): T {
  const panel = sessions.renderPanel(pad, showKeypad);
  const overlay = sessions.renderOverlay();
  return {
    ...props,
    toolPanelOpen: sessions.anyOpen || Boolean(props.toolPanelOpen),
    hint: sessions.hint ?? props.hint,
    ...(overlay
      ? { canvasUnderlay: createElement(Fragment, null, props.canvasUnderlay, overlay) }
      : {}),
    viewChrome: panel ? createElement(Fragment, null, props.viewChrome, panel) : props.viewChrome,
  };
}

/** Part/Sketch controller wrapper binding `useProjectImageSessions` to workspace models and toast. */
export function useImageWorkspacePart(args: {
  readonly runtime: ProjectImageSessionsDeps['runtime'];
  readonly doc: ProjectDocument;
  readonly camera: ProjectImageSessionsDeps['camera'];
  readonly viewport: ProjectImageSessionsDeps['viewport'];
  readonly modelUi: ModelWorkspace;
  readonly outlinerSelectedId: NodeId | null;
  readonly showToast: ProjectImageSessionsDeps['showToast'];
  readonly onBeforeOpen: () => void;
}): ProjectImageSessions {
  const { modelUi } = args;
  return useProjectImageSessions({
    runtime: args.runtime,
    doc: args.doc,
    camera: args.camera,
    viewport: args.viewport,
    built: modelUi.lastRebuild ?? null,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    outlinerSelectedId: args.outlinerSelectedId,
    showToast: args.showToast,
    onBeforeOpen: args.onBeforeOpen,
    setOpenMenu: () => undefined,
    clearSelection: () => {
      modelUi.setSelectedSolids(() => []);
    },
  });
}

export type { ImagePlacement };
