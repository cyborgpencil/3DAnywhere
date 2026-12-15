import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { isFeatureEnabled, type CameraState, type NodeId } from '@3da/core';
import {
  OffAxisSketchOverlay,
  SketchCanvas,
  type OpenEndBadgeOverlay,
  type RenderGhostFlatBody,
  type SketchSceneData,
} from '@3da/ui';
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

function computeLiveScene(params: LiveSketchSceneParams, camera: CameraState): SketchSceneData {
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
  if (!params.ghostFlatBodies) return vm.scene;
  return {
    ...vm.scene,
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

  const activeScene = useMemo(
    () => (needsCameraSync && liveCamera ? computeLiveScene(params, liveCamera) : baseScene),
    [needsCameraSync, liveCamera, params, baseScene],
  );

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
