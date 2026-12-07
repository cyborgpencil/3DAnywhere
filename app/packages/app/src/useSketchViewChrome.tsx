import { useMemo, useRef, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import { formatLength, type CameraState, type NodeId, type ProjectDocument } from '@3da/core';
import type {
  ModelSelectionRef,
  MoveGizmoRenderState,
  SelectMode,
  ToolPreviewSpec,
  WorldSolidMesh,
} from '@3da/render';
import {
  ViewCubeCluster,
  type OpenMenuKind,
  type PlaneChoiceOption,
  type SelectedFaceOption,
  type ViewCubeFace,
  type ViewToolsProps,
} from '@3da/ui';
import { LazyNewSketchPanel, LazyShortcutHelp } from './panels/LazyPanels';
import type { MovePreview } from '../../features/move/src/index';
import { cubePickFromUv, viewModeFromCamera } from '../../features/view-cube/src/index';
import type { IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { cancelCameraAnimation } from './cameraAnimation';
import { buildWorldImageQuads } from './images/imageProjection';
import {
  getImageEntriesSnapshot,
  getPreviewImageOverride,
  subscribeImagePreview,
  subscribeImages,
} from './images/imageRegistry';
import type { AppRuntime } from './runtime';
import { getActivePlaneFrame } from './sketchProjection';
import {
  applyCubeFaceTap,
  applyCubeSnap,
  applyFitAll,
  applyLookAtSelection,
  applyOrbitDrag,
  applyRoll,
  applySetProjection,
} from './sketchViewCubeHandlers';
import {
  buildMovedPlanePreviews,
  buildMovedSketchPreviewLinework,
  buildWorldSketchModel,
} from './worldSketchBuilder';
import { LazyWorldViewCanvas } from './world/LazyWorldViewCanvas';
import type { ghostSketchLinework } from './modeView/modeViewScene';
import { useModeScene } from './modeView/useModeView';

function buildViewTools(deps: {
  readonly runtime: AppRuntime;
  readonly camera: CameraState;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly outlinerSelectedNodeId: NodeId | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}): ViewToolsProps {
  const { runtime } = deps;
  return {
    projection: deps.camera.projection,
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
        solids: deps.solids,
        selectedSolids: deps.selectedSolids,
        selectedPointId: runtime.idleNodeController.getSnapshot().selectedPointId,
        outlinerSelectedNodeId: deps.outlinerSelectedNodeId,
      });
      deps.showToast(`Looking at ${target.label}`);
    },
  };
}

function renderViewChrome(deps: {
  readonly runtime: AppRuntime;
  readonly camera: CameraState;
  readonly lockedFace: ViewCubeFace | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly viewTools: ViewToolsProps;
  readonly newSketchOpen: boolean;
  readonly changePlaneOpen?: boolean | undefined;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnPlane: (plane: 'XY' | 'XZ' | 'YZ') => void;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchBasePlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onChangeSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchPlane?: ((planeId: NodeId) => void) | undefined;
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
        onButtonHint={deps.onButtonHint}
        onFacePick={(pick) => {
          const action = cubePickFromUv(pick.face, pick.u, pick.v, pick.shiftKey);
          if (action.kind === 'lock') applyCubeFaceTap(runtime, action.face);
          else applyCubeSnap(runtime, action.view);
        }}
        onOrbitStart={() => {
          cubeDragCameraRef.current = runtime.store.getCamera();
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
      {deps.newSketchOpen || deps.changePlaneOpen ? (
        <LazyNewSketchPanel
          viewport={deps.viewport}
          top={96}
          title={deps.changePlaneOpen ? 'Change sketch plane' : undefined}
          selectedFace={deps.selectedFace}
          planes={deps.changePlaneOpen ? deps.existingPlanes : undefined}
          onChooseBasePlane={
            deps.changePlaneOpen
              ? (deps.onChangeSketchBasePlane ?? deps.onCreateSketchOnPlane)
              : deps.onCreateSketchOnPlane
          }
          onChooseSelectedFace={
            deps.changePlaneOpen ? deps.onChangeSketchOnFace : deps.onCreateSketchOnFace
          }
          onChoosePlane={deps.changePlaneOpen ? deps.onChangeSketchPlane : undefined}
          onCancel={deps.onCloseNewSketch}
        />
      ) : null}
    </>
  );
}

function useMovePreviewLayers(
  doc: ProjectDocument,
  idleDrag: IdleNodeSnapshot['dragState'] | undefined,
  movePreview: MovePreview | null | undefined,
) {
  const moveEnt = movePreview?.entities;
  const model = useMemo(
    () =>
      buildWorldSketchModel(
        doc,
        idleDrag,
        moveEnt ? { sketchId: moveEnt.sketchId, positions: moveEnt.positions } : null,
      ),
    [doc, idleDrag, moveEnt],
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

function useWorldImages(doc: ProjectDocument) {
  const imageEntries = useSyncExternalStore(subscribeImages, getImageEntriesSnapshot);
  const previewOverride = useSyncExternalStore(subscribeImagePreview, getPreviewImageOverride);
  return useMemo(
    () => buildWorldImageQuads(doc, imageEntries, previewOverride),
    [doc, imageEntries, previewOverride],
  );
}

export type SketchViewChromeDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly idleDrag?: IdleNodeSnapshot['dragState'] | undefined;
  readonly camera: CameraState;
  readonly lockedFace: ViewCubeFace | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly gridSizeMm: number;
  readonly viewMode: 'sketch' | '3d-view';
  readonly uiMode?: 'sketch' | 'part' | undefined;
  readonly newSketchOpen: boolean;
  readonly changePlaneOpen?: boolean | undefined;
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnPlane: (plane: 'XY' | 'XZ' | 'YZ') => void;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchBasePlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onChangeSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchPlane?: ((planeId: NodeId) => void) | undefined;
  readonly onCloseNewSketch: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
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
  readonly selectBox?: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  } | null;
  readonly outlinerSelectedNodeId?: NodeId | null | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

export function useSketchViewChrome(deps: SketchViewChromeDeps): {
  readonly canvasUnderlay: ReactNode;
  readonly viewChrome: ReactNode;
  readonly viewTools: ViewToolsProps;
  readonly cursorReadout: string | null;
} {
  const { runtime, doc, idleDrag, camera, viewport } = deps;
  const { model, movedSketches, previewPlanes } = useMovePreviewLayers(
    doc,
    idleDrag,
    deps.movePreview,
  );
  const worldImages = useWorldImages(doc);
  const { solids, ghostSketches } = useModeScene(runtime, doc, deps.solids, deps.uiMode);
  const cubeDragCameraRef = useRef<CameraState | null>(null);
  const canvasUnderlay = renderWorldUnderlay(deps, {
    model,
    solids,
    ghostSketches,
    movedSketches,
    previewPlanes,
    worldImages,
  });

  const viewTools = buildViewTools({
    runtime,
    camera,
    solids: solids ?? [],
    selectedSolids: deps.selectedSolids ?? [],
    outlinerSelectedNodeId: deps.outlinerSelectedNodeId ?? null,
    showToast: deps.showToast,
  });

  const viewChrome = renderViewChrome({
    runtime,
    camera,
    lockedFace: deps.lockedFace,
    viewport,
    viewTools,
    newSketchOpen: deps.newSketchOpen,
    changePlaneOpen: deps.changePlaneOpen,
    selectedFace: deps.selectedFace,
    existingPlanes: deps.existingPlanes,
    onCreateSketchOnPlane: deps.onCreateSketchOnPlane,
    onCreateSketchOnFace: deps.onCreateSketchOnFace,
    onChangeSketchBasePlane: deps.onChangeSketchBasePlane,
    onChangeSketchOnFace: deps.onChangeSketchOnFace,
    onChangeSketchPlane: deps.onChangeSketchPlane,
    onCloseNewSketch: deps.onCloseNewSketch,
    onButtonHint: deps.onButtonHint,
    cubeDragCameraRef,
  });
  const viewChromeWithHelp = withShortcutHelp(viewChrome, deps.openMenu, deps.onCloseMenu);

  return {
    canvasUnderlay,
    viewChrome: viewChromeWithHelp,
    viewTools,
    cursorReadout: deps.cursorReadout ?? null,
  };
}

function renderWorldUnderlay(
  deps: Parameters<typeof useSketchViewChrome>[0],
  scene: {
    readonly model: ReturnType<typeof buildWorldSketchModel>;
    readonly solids: readonly WorldSolidMesh[] | undefined;
    readonly ghostSketches: ReturnType<typeof ghostSketchLinework>;
    readonly movedSketches: ReturnType<typeof buildMovedSketchPreviewLinework> | null;
    readonly previewPlanes: ReturnType<typeof buildMovedPlanePreviews> | undefined;
    readonly worldImages: ReturnType<typeof buildWorldImageQuads>;
  },
): ReactElement {
  const { model } = scene;
  const { camera, viewport, gridSizeMm } = deps;
  const extraLines = [...(scene.ghostSketches?.lines ?? []), ...(scene.movedSketches?.lines ?? [])];
  const extraPolylines = [
    ...(scene.ghostSketches?.polylines ?? []),
    ...(scene.movedSketches?.polylines ?? []),
  ];
  return (
    <>
      <LazyWorldViewCanvas
        visible={
          deps.uiMode !== 'sketch' || deps.viewMode === '3d-view' || Boolean(deps.changePlaneOpen)
        }
        preloadNow={deps.uiMode === 'part' || Boolean(deps.changePlaneOpen)}
        camera={camera}
        viewport={viewport}
        frame={model.renderFrame}
        gridSizeMm={gridSizeMm}
        lines={extraLines.length > 0 ? [...model.lines, ...extraLines] : model.lines}
        polylines={
          extraPolylines.length > 0 ? [...model.polylines, ...extraPolylines] : model.polylines
        }
        points={model.points}
        solids={deps.changePlaneOpen ? deps.solids : scene.solids}
        images={scene.worldImages}
        toolPreview={deps.toolPreview}
        previewPlanes={scene.previewPlanes}
        selectedSolids={deps.selectedSolids}
        moveGizmo={deps.moveGizmo}
        hoveredSolids={deps.hoveredSolids}
        selectMode={deps.changePlaneOpen ? 'face' : deps.selectMode}
        xray={deps.xray}
        showGrid={deps.showGrid}
      />
      {sketchSelectBox(deps.selectBox ?? null)}
    </>
  );
}

function withShortcutHelp(
  viewChrome: ReactNode,
  openMenu: OpenMenuKind | undefined,
  onClose: (() => void) | undefined,
): ReactElement {
  return (
    <>
      {viewChrome}
      {openMenu === 'shortcut-help' ? <LazyShortcutHelp onClose={() => onClose?.()} /> : null}
    </>
  );
}

function sketchSelectBox(
  box: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  } | null,
): ReactElement | null {
  if (!box) return null;
  const crossing = box.x2 < box.x1;
  return (
    <div
      className={`sketch-select-box${crossing ? ' sketch-select-box--crossing' : ''}`}
      data-testid="sketch-select-box"
      data-mode={crossing ? 'crossing' : 'inside'}
      style={{
        left: Math.min(box.x1, box.x2),
        top: Math.min(box.y1, box.y2),
        width: Math.abs(box.x2 - box.x1),
        height: Math.abs(box.y2 - box.y1),
      }}
    />
  );
}

function useChromeLiveState(runtime: AppRuntime) {
  const counts = useSyncExternalStore(runtime.subscribeCounts, runtime.getHarnessCounts);
  const device = useSyncExternalStore(runtime.subscribeInputDevice, runtime.getLastInputDevice);
  const selection = useSyncExternalStore(
    runtime.sketchSelection.subscribe,
    runtime.sketchSelection.getSnapshot,
  );
  return { counts, device, selection };
}

function formatCursorReadout(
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

export type RailAndViewChromeDeps = {
  readonly runtime: AppRuntime;
  readonly rt: {
    readonly doc: ProjectDocument;
    readonly idleNode?: IdleNodeSnapshot | undefined;
    readonly camera: CameraState;
    readonly lockedFace: ViewCubeFace | null;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly snapSettings: { readonly gridSizeMm: number; readonly showGrid?: boolean | undefined };
    readonly toolSnapshot?: { readonly activeToolId: string | null } | undefined;
  };
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly uiMode?: 'sketch' | 'part' | undefined;
  readonly railCallbacks: {
    readonly onCreateSketchOnPlane: (plane: 'XY' | 'XZ' | 'YZ') => void;
  };
  readonly selectedFace?: SelectedFaceOption | undefined;
  readonly existingPlanes?: readonly PlaneChoiceOption[] | undefined;
  readonly onCreateSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchBasePlane?: ((plane: 'XY' | 'XZ' | 'YZ') => void) | undefined;
  readonly onChangeSketchOnFace?: (() => void) | undefined;
  readonly onChangeSketchPlane?: ((planeId: NodeId) => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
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
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
};

export type RailAndViewChromeResult = {
  readonly viewMode: 'sketch' | '3d-view';
  readonly canvasUnderlay: ReactNode;
  readonly viewChrome: ReactNode;
  readonly viewTools: ViewToolsProps;
  readonly cursorReadout: string | null;
};

export function useRailAndViewChrome(deps: RailAndViewChromeDeps): RailAndViewChromeResult {
  const viewMode =
    deps.uiMode === 'sketch'
      ? viewModeFromCamera(deps.rt.camera, getActivePlaneFrame(deps.rt.doc).normal)
      : '3d-view';
  const live = useChromeLiveState(deps.runtime);
  const hideCursor =
    deps.openMenu !== 'none' ||
    Boolean(deps.rt.toolSnapshot?.activeToolId) ||
    Boolean(deps.extrudeOpen) ||
    Boolean(deps.booleanOpen);
  const cursorReadout = formatCursorReadout(
    live.device,
    live.counts.lastHoverMm,
    deps.rt.doc.units,
    hideCursor,
  );
  const closeMenu = () => {
    deps.setOpenMenu('none');
  };
  const chrome = useSketchViewChrome({
    runtime: deps.runtime,
    doc: deps.rt.doc,
    idleDrag: deps.rt.idleNode?.dragState,
    camera: deps.rt.camera,
    lockedFace: deps.rt.lockedFace,
    viewport: deps.rt.viewport,
    gridSizeMm: deps.rt.snapSettings.gridSizeMm,
    showGrid: deps.rt.snapSettings.showGrid,
    hoveredSolids: deps.hoveredSolids,
    selectMode: deps.selectMode,
    xray: deps.xray,
    cursorReadout,
    openMenu: deps.openMenu,
    selectBox: live.selection.box,
    onCloseMenu: closeMenu,
    viewMode,
    uiMode: deps.uiMode,
    newSketchOpen: deps.openMenu === 'new-sketch',
    changePlaneOpen: deps.uiMode === 'sketch' && deps.openMenu === 'change-plane',
    selectedFace: deps.selectedFace,
    existingPlanes: deps.existingPlanes,
    onCreateSketchOnPlane: deps.railCallbacks.onCreateSketchOnPlane,
    onCreateSketchOnFace: deps.onCreateSketchOnFace,
    onChangeSketchBasePlane: deps.onChangeSketchBasePlane,
    onChangeSketchOnFace: deps.onChangeSketchOnFace,
    onChangeSketchPlane: deps.onChangeSketchPlane,
    onCloseNewSketch: closeMenu,
    showToast: deps.showToast,
    solids: deps.solids,
    toolPreview: deps.toolPreview,
    movePreview: deps.movePreview,
    selectedSolids: deps.selectedSolids,
    moveGizmo: deps.moveGizmo,
    outlinerSelectedNodeId: deps.outlinerSelectedNodeId,
    onButtonHint: deps.onButtonHint,
  });
  return {
    viewMode,
    cursorReadout,
    canvasUnderlay: chrome.canvasUnderlay,
    viewChrome: chrome.viewChrome,
    viewTools: chrome.viewTools,
  };
}
