import { createElement, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { MotionDisplayProps } from './motion/useMotionDisplay';
import type { DiscreteCameraState } from './camera/useCameraSelectors';
import { LiveCursorReadout } from './camera/LiveCursorReadout';
import {
  formatLength,
  is3DSketch,
  isFeatureEnabled,
  type CameraState,
  type NodeId,
  type Pcb3dOverlaySpec,
  type ProjectDocument,
  type RenderLookSpec,
  type SketchBasePlaneChoice,
} from '@3da/core';
import type {
  CamOverlaySpec,
  ModelSelectionRef,
  MoveGizmoRenderState,
  PrintabilityOverlayVisual,
  SelectMode,
  ToolPreviewSpec,
  WorldLineSeg,
  WorldPlanePreview,
  WorldPointMark,
  WorldPolyline,
  WorldScanCloud,
  WorldSolidMesh,
} from '@3da/render';
import {
  type OpenMenuKind,
  type PlaneChoiceOption,
  type SelectedFaceOption,
  type ViewCubeFace,
  type ViewToolsProps,
} from '@3da/ui';
import type { MovePreview } from '../../features/move/src/index';
import { viewModeFromCamera, type SnapTempGridState } from '../../features/view-cube/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import type { AppRuntime } from './runtime';
import { getActivePlaneFrame } from './sketchProjection';
import { useSketchViewChrome } from './useSketchViewChrome';
import type { buildMovedPlanePreviews } from './worldSketchBuilder';

function subscribeNever(): () => void {
  return () => undefined;
}

/** Formats the bottom-status cursor readout string for mouse hover inside the canvas. */
export function formatCursorReadout(
  device: string,
  point: { readonly x: number; readonly y: number } | null,
  units: ProjectDocument['units'],
  hidden: boolean,
): string | null {
  if (hidden || device !== 'mouse' || !point) return null;
  const fmt = (mm: number): string =>
    formatLength(mm, units.displayUnit, { precision: units.precision, includeUnit: false });
  return `X ${fmt(point.x)}  Y ${fmt(point.y)} ${units.displayUnit}`;
}

function useChromeLiveState(runtime: AppRuntime, imperative: boolean) {
  const counts = useSyncExternalStore(
    imperative ? subscribeNever : runtime.subscribeCounts,
    runtime.getHarnessCounts,
  );
  const device = useSyncExternalStore(runtime.subscribeInputDevice, runtime.getLastInputDevice);
  const selection = useSyncExternalStore(
    runtime.sketchSelection.subscribe,
    runtime.sketchSelection.getSnapshot,
  );
  const externalToolPreview = useSyncExternalStore(
    runtime.model.externalToolPreview.subscribe,
    runtime.model.externalToolPreview.get,
  );
  return { counts, device, selection, externalToolPreview };
}

export type RailAndViewChromeDeps = {
  readonly runtime: AppRuntime;
  readonly rt: {
    readonly doc: ProjectDocument;
    readonly idleNode?: IdleNodeSnapshot | undefined;
    readonly camera: CameraState;
    readonly discreteCamera?: DiscreteCameraState | undefined;
    readonly lockedFace: ViewCubeFace | null;
    readonly snapTempGrid?: SnapTempGridState | null | undefined;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly snapSettings: { readonly gridSizeMm: number; readonly showGrid?: boolean | undefined };
    readonly toolSnapshot?: { readonly activeToolId: string | null } | undefined;
  };
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly uiMode?: 'sketch' | 'part' | 'cam' | 'scan' | 'mesh' | 'render' | undefined;
  readonly railCallbacks: {
    readonly onCreateSketchOnPlane: (plane: SketchBasePlaneChoice) => void;
  };
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
  readonly onCreateSketchOnViewPlane?: (() => void) | undefined;
  readonly onHoverViewPlane?: ((hovered: boolean) => void) | undefined;
  readonly newSketchPlanePreviews?: ReturnType<typeof buildMovedPlanePreviews> | undefined;
  readonly autoPlanePreview?: WorldPlanePreview | null | undefined;
  readonly onChangeSketchBasePlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onChangeSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchPlane?: ((planeId: NodeId) => void) | undefined;
  readonly onChangeSketchViewPlane?: (() => void) | undefined;
  readonly onCreateSketchOnPlaneNode?: ((planeId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onChoose3DSketch?: (() => void) | undefined;
  readonly sketch3dPreview?:
    | {
        readonly lines: readonly WorldLineSeg[];
        readonly polylines: readonly WorldPolyline[];
      }
    | null
    | undefined;
  readonly sketch3dHudChrome?: ReactNode | undefined;
  readonly constructOpen?: boolean | undefined;
  readonly constructPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly splitPreviewPlanes?: readonly WorldPlanePreview[] | undefined;
  readonly constructVisuals?:
    | {
        readonly planes: readonly WorldPlanePreview[];
        readonly lines: readonly WorldLineSeg[];
        readonly points: readonly WorldPointMark[];
      }
    | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly allSolids?: readonly WorldSolidMesh[] | undefined;
  readonly ghostOutlines?: readonly WorldSolidMesh[] | undefined;
  readonly ghostOutlineSketchIds?: readonly NodeId[] | undefined;
  readonly selectedImageIds?: readonly NodeId[] | undefined;
  readonly activeImageId?: NodeId | null | undefined;
  readonly ghostOutlineImageIds?: readonly NodeId[] | undefined;
  readonly toolPreview?: ToolPreviewSpec | null | undefined;
  readonly movePreview?: MovePreview | null | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly selectMode?: SelectMode | undefined;
  readonly xray?: boolean | undefined;
  readonly extrudeOpen?: boolean | undefined;
  readonly booleanOpen?: boolean | undefined;
  readonly outlinerSelectedNodeId?: NodeId | null | undefined;
  readonly outlinerSelectedNodeIds?: readonly NodeId[] | undefined;
  readonly activeFeatureSketchIds?: readonly NodeId[] | undefined;
  readonly camOverlay?: CamOverlaySpec | null | undefined;
  readonly pcb3dOverlay?: Pcb3dOverlaySpec | null | undefined;
  readonly renderLook?: RenderLookSpec | null | undefined;
  readonly printabilityOverlay?: PrintabilityOverlayVisual | null | undefined;
  readonly scanClouds?: readonly WorldScanCloud[] | undefined;
  readonly motionDisplay?: MotionDisplayProps | undefined;
  readonly showGrid?: boolean | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

export type RailAndViewChromeResult = {
  readonly viewMode: 'sketch' | '3d-view';
  readonly canvasUnderlay: ReactNode;
  readonly viewChrome: ReactNode;
  readonly viewTools: ViewToolsProps;
  readonly cursorReadout: string | null;
  readonly cursorReadoutSlot?: ReactNode | undefined;
  readonly a11ySelectionCount: number;
};

/** Sketch selection and hover as the 3D view draws them (stable between unrelated renders). */
function useSketchHighlight(selection: {
  readonly entityIds: readonly string[];
  readonly hoveredEntityId: string | null;
}) {
  return useMemo(
    () => ({ selectedIds: selection.entityIds, hoveredId: selection.hoveredEntityId }),
    [selection.entityIds, selection.hoveredEntityId],
  );
}

function railChromePlaneArgs(deps: RailAndViewChromeDeps) {
  return {
    selectedFace: deps.selectedFace,
    existingPlanes: deps.existingPlanes,
    onCreateSketchOnPlane: deps.railCallbacks.onCreateSketchOnPlane,
    onCreateSketchOnViewPlane: deps.onCreateSketchOnViewPlane,
    onHoverViewPlane: deps.onHoverViewPlane,
    newSketchPlanePreviews: deps.newSketchPlanePreviews,
    autoPlanePreview: deps.autoPlanePreview,
    onCreateSketchOnFace: deps.onCreateSketchOnFace,
    onChangeSketchBasePlane: deps.onChangeSketchBasePlane,
    onChangeSketchOnFace: deps.onChangeSketchOnFace,
    onChangeSketchPlane: deps.onChangeSketchPlane,
    onChangeSketchViewPlane: deps.onChangeSketchViewPlane,
    onCreateSketchOnPlaneNode: deps.onCreateSketchOnPlaneNode,
    onOpenAddPlane: deps.onOpenAddPlane,
    onChoose3DSketch: deps.onChoose3DSketch,
  };
}

function useSketchChromeForRail(
  deps: RailAndViewChromeDeps,
  viewMode: ReturnType<typeof viewModeFromCamera> | '3d-view',
  live: ReturnType<typeof useChromeLiveState>,
  cursorReadout: ReturnType<typeof formatCursorReadout>,
  sketchHighlight: ReturnType<typeof useSketchHighlight>,
) {
  const { rt } = deps;
  const closeMenu = () => {
    deps.setOpenMenu('none');
  };
  return useSketchViewChrome({
    runtime: deps.runtime,
    doc: rt.doc,
    idleDrag: rt.idleNode?.dragState,
    camera: rt.camera,
    discreteProjection: rt.discreteCamera?.projection,
    lockedFace: rt.lockedFace,
    snapTempGrid: rt.snapTempGrid ?? null,
    viewport: rt.viewport,
    gridSizeMm: rt.snapSettings.gridSizeMm,
    showGrid: deps.showGrid ?? rt.snapSettings.showGrid,
    hoveredSolids: deps.hoveredSolids,
    selectMode: deps.selectMode,
    xray: deps.xray,
    cursorReadout,
    openMenu: deps.openMenu,
    sketchHighlight,
    selectBox: live.selection.box,
    selectCircle: live.selection.circle,
    selectLasso: live.selection.lasso,
    paintBrush: live.selection.paintBrush,
    onCloseMenu: closeMenu,
    viewMode,
    uiMode: deps.uiMode,
    newSketchOpen: deps.openMenu === 'new-sketch',
    changePlaneOpen: deps.uiMode === 'sketch' && deps.openMenu === 'change-plane',
    ...railChromePlaneArgs(deps),
    sketch3dPreview: deps.sketch3dPreview,
    sketch3dHudChrome: deps.sketch3dHudChrome,
    constructOpen: deps.constructOpen,
    constructPreviewPlanes: deps.constructPreviewPlanes,
    splitPreviewPlanes: deps.splitPreviewPlanes,
    constructVisuals: deps.constructVisuals,
    onCloseNewSketch: closeMenu,
    showToast: deps.showToast,
    solids: deps.solids,
    allSolids: deps.allSolids,
    ghostOutlines: deps.ghostOutlines,
    ghostOutlineSketchIds: deps.ghostOutlineSketchIds,
    selectedImageIds: deps.selectedImageIds,
    activeImageId: deps.activeImageId,
    ghostOutlineImageIds: deps.ghostOutlineImageIds,
    coarsePointer: live.device === 'touch',
    toolPreview: deps.toolPreview,
    movePreview: deps.movePreview,
    selectedSolids: deps.selectedSolids,
    moveGizmo: deps.moveGizmo,
    outlinerSelectedNodeId: deps.outlinerSelectedNodeId,
    outlinerSelectedNodeIds: deps.outlinerSelectedNodeIds,
    activeFeatureSketchIds: deps.activeFeatureSketchIds,
    camOverlay: deps.camOverlay,
    pcb3dOverlay: deps.pcb3dOverlay,
    renderLook: deps.renderLook,
    printabilityOverlay: deps.printabilityOverlay,
    scanClouds: deps.scanClouds,
    motionDisplay: deps.motionDisplay,
    editingParamInstanceId: live.externalToolPreview?.editingInstanceId ?? null,
    onButtonHint: deps.onButtonHint,
  });
}

export function useRailAndViewChrome(deps: RailAndViewChromeDeps): RailAndViewChromeResult {
  const { rt } = deps;
  const activeSketch =
    rt.doc.activeSketchId !== null ? rt.doc.nodes[rt.doc.activeSketchId] : undefined;
  const viewMode =
    rt.discreteCamera?.viewMode ??
    (deps.uiMode === 'sketch' && rt.doc.activeSketchId !== null && !is3DSketch(activeSketch)
      ? viewModeFromCamera(rt.camera, getActivePlaneFrame(rt.doc).normal)
      : '3d-view');
  const imperative = isFeatureEnabled('imperativeCameraOverlays');
  const live = useChromeLiveState(deps.runtime, imperative);
  const hideCursor = Boolean(
    deps.openMenu !== 'none' ||
    rt.toolSnapshot?.activeToolId ||
    deps.extrudeOpen ||
    deps.booleanOpen,
  );
  const cursorReadout = imperative
    ? null
    : formatCursorReadout(live.device, live.counts.lastHoverMm, rt.doc.units, hideCursor);
  const cursorReadoutSlot = imperative
    ? createElement(LiveCursorReadout, {
        runtime: deps.runtime,
        units: rt.doc.units,
        hidden: hideCursor,
      })
    : undefined;
  const sketchHighlight = useSketchHighlight(live.selection);
  const chrome = useSketchChromeForRail(deps, viewMode, live, cursorReadout, sketchHighlight);
  return {
    viewMode,
    canvasUnderlay: chrome.canvasUnderlay,
    viewChrome: chrome.viewChrome,
    viewTools: chrome.viewTools,
    cursorReadout: chrome.cursorReadout,
    cursorReadoutSlot,
    a11ySelectionCount: chrome.a11ySelectionCount,
  };
}
