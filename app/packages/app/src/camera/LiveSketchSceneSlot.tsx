import { useEffect, useMemo, useState, useSyncExternalStore, type ReactElement } from 'react';
import {
  findBasePlaneId,
  getSketchNode,
  isFeatureEnabled,
  type CameraState,
  type NodeId,
} from '@3da/core';
import {
  OffAxisSketchOverlay,
  SketchCanvas,
  type OpenEndBadgeOverlay,
  type RenderGhostFlatBody,
  type SketchSceneData,
} from '@3da/ui';
import { buildSketchArtboards } from '../draw/drawArtboardBuilder';
import { getDrawLayersUiSnapshot, subscribeDrawLayersUi } from '../draw/drawLayersState';
import { buildSketchImageRenderables } from '../images/imageProjection';
import { computeGhostFlatSvgTransform } from '../modeView/ghostFlatOutline';
import type { AppRuntime } from '../runtime';
import { getActivePlaneFrame, projectSketchToCanvas } from '../sketchProjection';
import { buildSketchViewportModel, type SketchViewportModelDeps } from '../sketchViewModel';

export type LiveSketchSceneParams = Omit<SketchViewportModelDeps, 'camera' | 'images'> & {
  readonly imageEntries: Parameters<typeof buildSketchImageRenderables>[4];
  readonly imagePreview: Parameters<typeof buildSketchImageRenderables>[5];
  readonly selectedImageIds: readonly NodeId[] | undefined;
  readonly ghostFlatBodies?: readonly RenderGhostFlatBody[] | undefined;
};

export type LiveSketchSceneSlotProps = {
  readonly runtime: AppRuntime;
  readonly viewMode: 'sketch' | '3d-view';
  readonly uiMode: string;
  readonly nodeSizeScale: number;
  readonly baseScene: SketchSceneData;
  readonly openEndBadges: readonly OpenEndBadgeOverlay[];
  readonly params: LiveSketchSceneParams;
};

function computeLiveScene(
  params: LiveSketchSceneParams,
  camera: CameraState,
  activeDocumentId: NodeId | null,
): SketchSceneData {
  const frame = getActivePlaneFrame(params.doc);
  const selectedImgSet =
    params.selectedImageIds && params.selectedImageIds.length > 0
      ? new Set(params.selectedImageIds)
      : undefined;
  const vm = buildSketchViewportModel({
    ...params,
    camera,
    images: buildSketchImageRenderables(
      params.doc,
      frame,
      camera,
      params.viewport,
      params.imageEntries,
      params.imagePreview,
      selectedImgSet,
    ),
  });
  const activePlaneId =
    (params.doc.activeSketchId
      ? getSketchNode(params.doc, params.doc.activeSketchId)?.planeId
      : undefined) ??
    findBasePlaneId(params.doc, 'XY') ??
    null;
  const artboards = buildSketchArtboards(params.doc, activeDocumentId, activePlaneId, (pt) =>
    projectSketchToCanvas(pt, params.viewport, camera, frame),
  );
  const baseWithArtboards = artboards ? { ...vm.scene, artboards } : vm.scene;
  if (!params.ghostFlatBodies) return baseWithArtboards;
  return {
    ...baseWithArtboards,
    ghostFlatBodies: params.ghostFlatBodies,
    ghostFlatTransform: computeGhostFlatSvgTransform((pt) =>
      projectSketchToCanvas(pt, params.viewport, camera, frame),
    ),
  };
}

/**
 * Isolated leaf rendering `SketchCanvas` + `OffAxisSketchOverlay` on imperative camera passes.
 * Holds zero camera subscriptions in Part/3D modes without active off-axis sketch graphics.
 */
export function LiveSketchSceneSlot(props: LiveSketchSceneSlotProps): ReactElement {
  const { runtime, viewMode, uiMode, nodeSizeScale, baseScene, openEndBadges, params } = props;
  const drawUi = useSyncExternalStore(subscribeDrawLayersUi, getDrawLayersUiSnapshot);
  const hasOffAxisContent =
    viewMode === '3d-view' &&
    ((baseScene.dimensionLeaders?.length ?? 0) > 0 ||
      (uiMode === 'sketch' && baseScene.closedRegionsPx.length > 0) ||
      openEndBadges.length > 0 ||
      baseScene.snap !== null ||
      baseScene.blockedDrag !== null);
  const needsCameraSync = viewMode === 'sketch' || hasOffAxisContent;
  const [liveCamera, setLiveCamera] = useState<CameraState | null>(() =>
    needsCameraSync && isFeatureEnabled('imperativeCameraOverlays')
      ? runtime.imperativeCamera.getCamera()
      : null,
  );

  useEffect(() => {
    if (!needsCameraSync || !isFeatureEnabled('imperativeCameraOverlays')) {
      setLiveCamera(null);
      return undefined;
    }
    setLiveCamera(runtime.imperativeCamera.getCamera());
    return runtime.imperativeCamera.subscribeFrame((cam) => {
      setLiveCamera(cam);
    }, 'overlay');
  }, [needsCameraSync, runtime]);

  const activeScene = useMemo(() => {
    if (needsCameraSync && liveCamera) {
      return computeLiveScene(params, liveCamera, drawUi.activeDocumentId);
    }
    if (viewMode === 'sketch' && isFeatureEnabled('drawMode')) {
      const cam = runtime.imperativeCamera.getCamera();
      const frame = getActivePlaneFrame(params.doc);
      const activePlaneId =
        (params.doc.activeSketchId
          ? getSketchNode(params.doc, params.doc.activeSketchId)?.planeId
          : undefined) ??
        findBasePlaneId(params.doc, 'XY') ??
        null;
      const artboards = buildSketchArtboards(
        params.doc,
        drawUi.activeDocumentId,
        activePlaneId,
        (pt) => projectSketchToCanvas(pt, params.viewport, cam, frame),
      );
      if (artboards) return { ...baseScene, artboards };
    }
    return baseScene;
  }, [needsCameraSync, liveCamera, params, drawUi.activeDocumentId, viewMode, runtime, baseScene]);

  return (
    <>
      <SketchCanvas
        scene={activeScene}
        visible={viewMode === 'sketch'}
        nodeSizeScale={nodeSizeScale}
      />
      <OffAxisSketchOverlay
        visible={viewMode === '3d-view'}
        leaders={activeScene.dimensionLeaders}
        closedRegionsPx={uiMode === 'sketch' ? activeScene.closedRegionsPx : undefined}
        openEndBadges={openEndBadges}
        snap={activeScene.snap}
        blockedDrag={activeScene.blockedDrag}
        nodeSizeScale={nodeSizeScale}
      />
    </>
  );
}
