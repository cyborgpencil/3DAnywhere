import { useMemo, useRef, type ReactElement, type ReactNode } from 'react';
import type { CameraState, ProjectDocument } from '@3da/core';
import { WorldViewCanvas, type ModelSelectionRef, type WorldSolidMesh } from '@3da/render';
import {
  NewSketchPanel,
  ViewCubeCluster,
  type OpenMenuKind,
  type ViewCubeFace,
  type ViewToolsProps,
} from '@3da/ui';
import { viewModeFromCamera } from '../../features/view-cube/src/index';
import { cancelCameraAnimation } from './cameraAnimation';
import type { AppRuntime } from './runtime';
import { getActivePlaneFrame } from './sketchProjection';
import {
  applyClusterZoom,
  applyFitAll,
  applyHome,
  applyIsoCorner,
  applyNamedCubeView,
  applyOrbitDrag,
  applyRoll,
  applyToggleProjection,
  lookAtActiveSketch,
} from './sketchViewCubeHandlers';
import { buildWorldSketchModel } from './worldSketchBuilder';

function buildViewTools(
  runtime: AppRuntime,
  projection: ViewToolsProps['projection'],
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): ViewToolsProps {
  return {
    projection,
    onRoll: (sign) => {
      applyRoll(runtime, sign);
    },
    onHome: () => {
      applyHome(runtime);
    },
    onFitAll: () => {
      applyFitAll(runtime);
    },
    onZoom: (scaleOut) => {
      applyClusterZoom(runtime, scaleOut);
    },
    onPanHint: () => {
      showToast('Pan: two fingers or Shift+middle drag', 'warn');
    },
    onToggleProjection: () => {
      applyToggleProjection(runtime);
    },
    onLookAt: () => {
      lookAtActiveSketch(runtime);
    },
  };
}

export function useSketchViewChrome(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly gridSizeMm: number;
  readonly viewMode: 'sketch' | '3d-view';
  readonly newSketchOpen: boolean;
  readonly onCreateSketchOnPlane: (plane: 'XY' | 'XZ' | 'YZ') => void;
  readonly onCloseNewSketch: () => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): {
  readonly canvasUnderlay: ReactNode;
  readonly viewChrome: ReactNode;
  readonly viewTools: ViewToolsProps;
} {
  const { runtime, doc, camera, viewport, gridSizeMm } = deps;
  const model = useMemo(() => buildWorldSketchModel(doc), [doc]);
  const cubeDragCameraRef = useRef<CameraState | null>(null);
  const canvasUnderlay: ReactElement = (
    <WorldViewCanvas
      visible={deps.viewMode === '3d-view'}
      camera={camera}
      viewport={viewport}
      frame={model.renderFrame}
      gridSizeMm={gridSizeMm}
      lines={model.lines}
      polylines={model.polylines}
      points={model.points}
      solids={deps.solids}
      selectedSolids={deps.selectedSolids}
    />
  );

  const viewTools = buildViewTools(runtime, camera.projection, deps.showToast);

  const viewChrome: ReactElement = (
    <>
      <ViewCubeCluster
        viewport={viewport}
        viewTools={viewTools}
        onButtonHint={deps.onButtonHint}
        onFacePick={(face: ViewCubeFace, u, v) => {
          applyNamedCubeView(runtime, face, u, v);
        }}
        onIsoCorner={() => {
          applyIsoCorner(runtime);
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
      {deps.newSketchOpen ? (
        <NewSketchPanel
          viewport={viewport}
          top={96}
          onChooseBasePlane={deps.onCreateSketchOnPlane}
          onCancel={deps.onCloseNewSketch}
        />
      ) : null}
    </>
  );

  return { canvasUnderlay, viewChrome, viewTools };
}

export function useRailAndViewChrome(deps: {
  readonly runtime: AppRuntime;
  readonly rt: {
    readonly doc: ProjectDocument;
    readonly camera: CameraState;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly snapSettings: { readonly gridSizeMm: number };
  };
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly railCallbacks: {
    readonly onCreateSketchOnPlane: (plane: 'XY' | 'XZ' | 'YZ') => void;
  };
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly solids?: readonly WorldSolidMesh[] | undefined;
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly onButtonHint?: ((hint: string | null) => void) | undefined;
}): {
  readonly viewMode: 'sketch' | '3d-view';
  readonly canvasUnderlay: ReactNode;
  readonly viewChrome: ReactNode;
  readonly viewTools: ViewToolsProps;
} {
  const viewMode = viewModeFromCamera(deps.rt.camera, getActivePlaneFrame(deps.rt.doc).normal);
  const chrome = useSketchViewChrome({
    runtime: deps.runtime,
    doc: deps.rt.doc,
    camera: deps.rt.camera,
    viewport: deps.rt.viewport,
    gridSizeMm: deps.rt.snapSettings.gridSizeMm,
    viewMode,
    newSketchOpen: deps.openMenu === 'new-sketch',
    onCreateSketchOnPlane: deps.railCallbacks.onCreateSketchOnPlane,
    onCloseNewSketch: () => {
      deps.setOpenMenu('none');
    },
    showToast: deps.showToast,
    solids: deps.solids,
    selectedSolids: deps.selectedSolids,
    onButtonHint: deps.onButtonHint,
  });
  return {
    viewMode,
    canvasUnderlay: chrome.canvasUnderlay,
    viewChrome: chrome.viewChrome,
    viewTools: chrome.viewTools,
  };
}
