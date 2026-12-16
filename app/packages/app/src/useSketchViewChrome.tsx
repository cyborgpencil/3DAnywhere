import { useMemo, useRef, type ReactElement, type ReactNode } from 'react';
import type { MotionDisplayProps } from './motion/useMotionDisplay';
import {
  isFeatureEnabled,
  isOppositeBasePlane,
  type CameraProjection,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type SketchBasePlaneChoice,
} from '@3da/core';
import type {
  CamOverlaySpec,
  GpuContextSnapshot,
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
  SelectShapesOverlay,
  ViewCubeCluster,
  modeDisplayLabel,
  type OpenMenuKind,
  type OverlayCirclePx,
  type OverlayPointPx,
  type PlaneChoiceOption,
  type SelectedFaceOption,
  type ViewCubeFace,
  type ViewToolsProps,
} from '@3da/ui';
import { LazyNewSketchPanel, LazyShortcutHelp } from './panels/LazyPanels';
import type { MovePreview } from '../../features/move/src/index';
import { cubePickFromUv, type SnapTempGridState } from '../../features/view-cube/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { cancelCameraAnimation } from './cameraAnimation';
import type { AppRuntime } from './runtime';
import {
  applyCubeFaceTap,
  applyCubeSnap,
  applyFitAll,
  applyLookAtSelection,
  applyOrbitDrag,
  applyRoll,
  applySetProjection,
} from './sketchViewCubeHandlers';
import type {
  buildMovedPlanePreviews,
  buildWorldSketchModel,
  WorldSketchHighlight,
} from './worldSketchBuilder';
import { LazyWorldViewCanvas } from './world/LazyWorldViewCanvas';
import { useGpuContextNotice } from './world/useGpuContextNotice';
import { useModeScene } from './modeView/useModeView';
import { resolveWorldUnderlayState } from './modeView/worldUnderlayState';
import {
  collectSelectedSketchIds,
  computeUnifiedA11ySelectionCount,
  useMovePreviewLayers,
  useWorldArtboards,
  useWorldImages,
} from './useWorldPreviewLayers';

function buildViewTools(deps: {
  readonly runtime: AppRuntime;
  readonly projection: CameraProjection;
  readonly solids: readonly WorldSolidMesh[];
  readonly allSolids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerSelectedNodeId: NodeId | null;
  readonly outlinerSelectedNodeIds?: readonly NodeId[] | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): ViewToolsProps {
  const { runtime } = deps;
  return {
    projection: deps.projection,
    onSetProjection: (projection) => {
      applySetProjection(runtime, projection);
    },
    onRoll: (sign) => {
      applyRoll(runtime, sign);
    },
    onFitAll: () => {
      applyFitAll(runtime, deps.solids);
    },
    onLookAt: () => {
      const target = applyLookAtSelection(runtime, {
        solids: deps.allSolids ?? deps.solids,
        selectedSolids: deps.selectedSolids,
        selectedPointId: runtime.idleNodeController.getSnapshot().selectedPointId,
        outlinerSelectedNodeId: deps.outlinerSelectedNodeId,
        outlinerSelectedNodeIds: deps.outlinerSelectedNodeIds,
      });
      deps.showToast(`Looking at ${target.label}`);
    },
  };
}

function renderNewSketchOrPlanePicker(props: {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly newSketchOpen: boolean;
  readonly changePlaneOpen?: boolean | undefined;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnPlane: (plane: SketchBasePlaneChoice) => void;
  readonly onCreateSketchOnViewPlane?: (() => void) | undefined;
  readonly onHoverViewPlane?: ((hovered: boolean) => void) | undefined;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchBasePlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onChangeSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchPlane?: ((planeId: NodeId) => void) | undefined;
  readonly onChangeSketchViewPlane?: (() => void) | undefined;
  readonly onCreateSketchOnPlaneNode?: ((planeId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onChoose3DSketch?: (() => void) | undefined;
  readonly onCloseNewSketch: () => void;
}): ReactElement | null {
  if (!props.newSketchOpen && !props.changePlaneOpen) return null;
  const change = Boolean(props.changePlaneOpen);
  return (
    <LazyNewSketchPanel
      viewport={props.viewport}
      top={96}
      title={change ? 'Change sketch plane' : undefined}
      selectedFace={props.selectedFace}
      planes={props.existingPlanes}
      onChooseBasePlane={
        change
          ? (plane) => {
              // Change mode lists only the three document planes.
              if (!isOppositeBasePlane(plane)) {
                (props.onChangeSketchBasePlane ?? props.onCreateSketchOnPlane)(plane);
              }
            }
          : props.onCreateSketchOnPlane
      }
      onChooseViewPlane={change ? props.onChangeSketchViewPlane : props.onCreateSketchOnViewPlane}
      onHoverViewPlane={change ? undefined : props.onHoverViewPlane}
      onChooseSelectedFace={change ? props.onChangeSketchOnFace : props.onCreateSketchOnFace}
      onChoosePlane={change ? props.onChangeSketchPlane : props.onCreateSketchOnPlaneNode}
      onOpenAddPlane={change ? undefined : props.onOpenAddPlane}
      onChoose3DSketch={change ? undefined : props.onChoose3DSketch}
      onCancel={props.onCloseNewSketch}
    />
  );
}

function renderViewChrome(deps: {
  readonly runtime: AppRuntime;
  readonly camera: CameraState;
  readonly lockedFace: ViewCubeFace | null;
  readonly snapTempGrid?: SnapTempGridState | null | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly viewTools: ViewToolsProps;
  readonly newSketchOpen: boolean;
  readonly changePlaneOpen?: boolean | undefined;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnPlane: (plane: SketchBasePlaneChoice) => void;
  readonly onCreateSketchOnViewPlane?: (() => void) | undefined;
  readonly onHoverViewPlane?: ((hovered: boolean) => void) | undefined;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchBasePlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onChangeSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchPlane?: ((planeId: NodeId) => void) | undefined;
  readonly onChangeSketchViewPlane?: (() => void) | undefined;
  readonly onCreateSketchOnPlaneNode?: ((planeId: NodeId) => void) | undefined;
  readonly onOpenAddPlane?: (() => void) | undefined;
  readonly onChoose3DSketch?: (() => void) | undefined;
  readonly onCloseNewSketch: () => void;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
  readonly cubeDragCameraRef: { current: CameraState | null };
}): ReactElement {
  const { runtime, cubeDragCameraRef } = deps;
  return (
    <>
      <ViewCubeCluster
        viewport={deps.viewport}
        camera={deps.camera}
        lockedFace={deps.lockedFace}
        viewTools={deps.viewTools}
        imperativeCamera={runtime.imperativeCamera}
        onButtonHint={deps.onButtonHint}
        onFacePick={(pick) => {
          const action = cubePickFromUv(pick.face, pick.u, pick.v, pick.shiftKey);
          if (action.kind === 'lock') applyCubeFaceTap(runtime, action.face);
          else applyCubeSnap(runtime, action.view);
        }}
        onOrbitStart={() => {
          cubeDragCameraRef.current = runtime.store.getCamera();
          runtime.clearSnapTempGrid();
        }}
        onOrbitDrag={(delta) => {
          applyOrbitDrag(runtime, delta);
        }}
        onOrbitCancel={() => {
          if (!cubeDragCameraRef.current) return;
          cancelCameraAnimation();
          runtime.store.setCamera(cubeDragCameraRef.current);
          cubeDragCameraRef.current = null;
        }}
      />
      {renderNewSketchOrPlanePicker(deps)}
    </>
  );
}

export type SketchViewChromeDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly idleDrag?: IdleNodeSnapshot['dragState'] | undefined;
  readonly camera: CameraState;
  readonly discreteProjection?: CameraProjection | undefined;
  readonly lockedFace: ViewCubeFace | null;
  readonly snapTempGrid?: SnapTempGridState | null | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly gridSizeMm: number;
  readonly viewMode: 'sketch' | '3d-view';
  readonly uiMode?: 'sketch' | 'part' | 'cam' | 'scan' | 'mesh' | undefined;
  readonly newSketchOpen: boolean;
  readonly changePlaneOpen?: boolean | undefined;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnPlane: (plane: SketchBasePlaneChoice) => void;
  readonly onCreateSketchOnViewPlane?: (() => void) | undefined;
  readonly onHoverViewPlane?: ((hovered: boolean) => void) | undefined;
  readonly newSketchPlanePreviews?: ReturnType<typeof buildMovedPlanePreviews> | undefined;
  readonly autoPlanePreview?: WorldPlanePreview | null | undefined;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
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
  readonly onCloseNewSketch: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly allSolids?: readonly WorldSolidMesh[] | undefined;
  readonly ghostOutlines?: readonly WorldSolidMesh[] | undefined;
  readonly ghostOutlineSketchIds?: readonly NodeId[] | undefined;
  readonly selectedImageIds?: readonly NodeId[] | undefined;
  readonly activeImageId?: NodeId | null | undefined;
  readonly ghostOutlineImageIds?: readonly NodeId[] | undefined;
  readonly coarsePointer?: boolean | undefined;
  readonly toolPreview?: ToolPreviewSpec | null | undefined;
  readonly movePreview?: MovePreview | null | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly moveGizmo?: MoveGizmoRenderState | null | undefined;
  readonly hoveredSolids?: readonly ModelSelectionRef[] | undefined;
  readonly selectMode?: SelectMode | undefined;
  readonly xray?: boolean | undefined;
  readonly showGrid?: boolean | undefined;
  readonly cursorReadout?: string | null | undefined;
  readonly openMenu?: OpenMenuKind | undefined;
  readonly onCloseMenu?: (() => void) | undefined;
  readonly sketchHighlight?: WorldSketchHighlight | undefined;
  readonly selectBox?: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  } | null;
  readonly selectCircle?: OverlayCirclePx | null | undefined;
  readonly selectLasso?: readonly OverlayPointPx[] | null | undefined;
  readonly paintBrush?: OverlayCirclePx | null | undefined;
  readonly outlinerSelectedNodeId?: NodeId | null | undefined;
  readonly outlinerSelectedNodeIds?: readonly NodeId[] | undefined;
  readonly activeFeatureSketchIds?: readonly NodeId[] | undefined;
  readonly camOverlay?: CamOverlaySpec | null | undefined;
  readonly printabilityOverlay?: PrintabilityOverlayVisual | null | undefined;
  readonly scanClouds?: readonly WorldScanCloud[] | undefined;
  readonly motionDisplay?: MotionDisplayProps | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

function buildViewChromeForDeps(
  deps: SketchViewChromeDeps,
  viewTools: ViewToolsProps,
  cubeDragCameraRef: { current: CameraState | null },
  gpuNotice: ReactNode,
): ReactNode {
  const chrome = renderViewChrome({
    runtime: deps.runtime,
    camera: deps.camera,
    lockedFace: deps.lockedFace,
    viewport: deps.viewport,
    viewTools,
    newSketchOpen: deps.newSketchOpen,
    changePlaneOpen: deps.changePlaneOpen,
    selectedFace: deps.selectedFace,
    existingPlanes: deps.existingPlanes,
    onCreateSketchOnPlane: deps.onCreateSketchOnPlane,
    onCreateSketchOnViewPlane: deps.onCreateSketchOnViewPlane,
    onHoverViewPlane: deps.onHoverViewPlane,
    onCreateSketchOnFace: deps.onCreateSketchOnFace,
    onChangeSketchBasePlane: deps.onChangeSketchBasePlane,
    onChangeSketchOnFace: deps.onChangeSketchOnFace,
    onChangeSketchPlane: deps.onChangeSketchPlane,
    onChangeSketchViewPlane: deps.onChangeSketchViewPlane,
    onCreateSketchOnPlaneNode: deps.onCreateSketchOnPlaneNode,
    onOpenAddPlane: deps.onOpenAddPlane,
    onChoose3DSketch: deps.onChoose3DSketch,
    onCloseNewSketch: deps.onCloseNewSketch,
    onButtonHint: deps.onButtonHint,
    cubeDragCameraRef,
  });
  return (
    <>
      {deps.sketch3dHudChrome || gpuNotice ? (
        <>
          {chrome}
          {deps.sketch3dHudChrome}
          {gpuNotice}
        </>
      ) : (
        chrome
      )}
      {deps.openMenu === 'shortcut-help' ? (
        <LazyShortcutHelp onClose={() => deps.onCloseMenu?.()} />
      ) : null}
    </>
  );
}

export function useSketchViewChrome(deps: SketchViewChromeDeps): {
  readonly canvasUnderlay: ReactNode;
  readonly viewChrome: ReactNode;
  readonly viewTools: ViewToolsProps;
  readonly cursorReadout: string | null;
  readonly a11ySelectionCount: number;
} {
  const { runtime, doc, idleDrag, camera } = deps;
  const { model, movedSketches, previewPlanes } = useMovePreviewLayers(
    doc,
    idleDrag,
    deps.movePreview,
    deps.sketchHighlight,
  );
  const worldImages = useWorldImages(
    doc,
    deps.selectedImageIds,
    deps.activeImageId,
    deps.ghostOutlineImageIds,
  );
  const worldArtboards = useWorldArtboards(doc);
  const selectedSketchIds = useMemo(
    () => collectSelectedSketchIds(deps.selectedSolids),
    [deps.selectedSolids],
  );
  const modeSceneKey =
    deps.uiMode === 'cam' || deps.uiMode === 'scan' || deps.uiMode === 'mesh'
      ? 'part'
      : deps.uiMode;
  const { solids, ghostSketches } = useModeScene(
    runtime,
    doc,
    deps.solids,
    modeSceneKey,
    deps.activeFeatureSketchIds,
    selectedSketchIds,
    deps.ghostOutlineSketchIds,
    selectedSketchIds,
  );
  const cubeDragCameraRef = useRef<CameraState | null>(null);
  const underlay = resolveWorldUnderlayState(deps, {
    model,
    solids,
    ghostSketches,
    movedSketches,
    previewPlanes,
    worldImages,
  });
  const { gpuRetryToken, onGpuContextChange, gpuNotice } = useGpuContextNotice({
    worldVisible: underlay.worldVisible,
    mode: deps.uiMode,
    showToast: deps.showToast,
  });
  const a11ySelectionCount = computeUnifiedA11ySelectionCount(deps, underlay.selectedSolids);
  const viewTools = buildViewTools({
    runtime,
    projection: deps.discreteProjection ?? camera.projection,
    solids: solids ?? [],
    allSolids: deps.allSolids,
    selectedSolids: deps.selectedSolids ?? [],
    outlinerSelectedNodeId: deps.outlinerSelectedNodeId ?? null,
    outlinerSelectedNodeIds: deps.outlinerSelectedNodeIds,
    showToast: deps.showToast,
  });
  return {
    canvasUnderlay: renderWorldUnderlay(
      deps,
      underlay,
      model.renderFrame,
      gpuRetryToken,
      onGpuContextChange,
      a11ySelectionCount,
      worldArtboards,
    ),
    viewChrome: buildViewChromeForDeps(deps, viewTools, cubeDragCameraRef, gpuNotice),
    viewTools,
    cursorReadout: deps.cursorReadout ?? null,
    a11ySelectionCount,
  };
}

function renderWorldUnderlay(
  deps: Parameters<typeof useSketchViewChrome>[0],
  u: ReturnType<typeof resolveWorldUnderlayState>,
  frame: ReturnType<typeof buildWorldSketchModel>['renderFrame'],
  gpuRetryToken: number,
  onGpuContextChange: (snapshot: GpuContextSnapshot) => void,
  a11ySelectionCount: number,
  artboards: ReturnType<typeof useWorldArtboards>,
): ReactElement {
  const effectiveUiMode =
    isFeatureEnabled('drawMode') && (deps.uiMode ?? 'sketch') === 'sketch'
      ? 'draw'
      : (deps.uiMode ?? 'sketch');
  return (
    <>
      <LazyWorldViewCanvas
        visible={u.worldVisible}
        imperativeCamera={deps.runtime.imperativeCamera}
        coarsePointer={deps.coarsePointer}
        a11yModeLabel={modeDisplayLabel(effectiveUiMode)}
        a11ySelectionCount={a11ySelectionCount}
        preloadNow={
          deps.uiMode === 'part' ||
          deps.uiMode === 'scan' ||
          (deps.scanClouds?.length ?? 0) > 0 ||
          Boolean(deps.sketch3dHudChrome) ||
          Boolean(deps.changePlaneOpen) ||
          deps.newSketchOpen ||
          Boolean(deps.constructOpen)
        }
        camera={deps.camera}
        viewport={deps.viewport}
        frame={frame}
        gridSizeMm={deps.gridSizeMm}
        lines={u.lines}
        polylines={u.polylines}
        points={u.points}
        solids={u.activeSolids}
        images={u.images}
        artboards={artboards}
        scanClouds={deps.scanClouds}
        displayScene={deps.motionDisplay?.displayScene}
        timeCursor={deps.motionDisplay?.timeCursor}
        onTimeCursorTick={deps.motionDisplay?.onTimeCursorTick}
        toolPreview={deps.toolPreview}
        camOverlay={deps.camOverlay}
        printabilityOverlay={deps.printabilityOverlay}
        previewPlanes={u.previewPlanes}
        selectedSolids={u.selectedSolids}
        ghostOutlines={deps.ghostOutlines}
        moveGizmo={u.moveGizmo as MoveGizmoRenderState | null | undefined}
        hoveredSolids={u.hoveredSolids}
        selectMode={deps.changePlaneOpen ? 'face' : deps.selectMode}
        xray={deps.xray}
        showGrid={u.showGrid}
        tempSnapGrid={u.tempSnapGrid}
        subscribeInteraction={deps.runtime.subscribeInteraction}
        gpuRetryToken={gpuRetryToken}
        onGpuContextChange={onGpuContextChange}
      />
      <SelectShapesOverlay
        box={deps.selectBox ?? null}
        boxTestId="sketch-select-box"
        circle={deps.selectCircle ?? null}
        circleTestId="sketch-select-circle"
        lasso={deps.selectLasso ?? null}
        lassoTestId="sketch-select-lasso"
        paintBrush={deps.paintBrush ?? null}
      />
    </>
  );
}

export { useRailAndViewChrome } from './useRailAndViewChrome';
