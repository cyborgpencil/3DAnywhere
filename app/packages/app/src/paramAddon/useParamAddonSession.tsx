import { Suspense, useCallback, useSyncExternalStore, type ReactElement } from 'react';
import type { CameraState, MotionProjectData, ProjectDocument, Vec3 } from '@3da/core';
import type { WorldToScreenProjector } from '../../../features/param-addon/src/LBracketGhostOverlay';
import { useParamAddonSession as useFeatureParamAddonSession } from '../../../features/param-addon/src/useParamAddonSession';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { AppRuntime } from '../runtime';
import { getLoadedWorldView, subscribeWorldViewLoaded } from '../world/worldViewLoader';
import { LazyParamAddonPanel, paramAddonLoader } from './paramAddonLoader';

function ParamAddonLiveOverlayHost(props: {
  readonly fallbackCamera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly render: (projectWorldToScreen: WorldToScreenProjector) => ReactElement | null;
}): ReactElement | null {
  const liveCamera = useLiveOverlayCamera(props.fallbackCamera, true);
  const worldView = useSyncExternalStore(subscribeWorldViewLoaded, getLoadedWorldView);
  const projectWorldToScreen = useCallback(
    (worldMm: Vec3) =>
      worldView ? worldView.projectWorldToScreen(worldMm, liveCamera, props.viewport) : null,
    [worldView, liveCamera, props.viewport],
  );
  return props.render(projectWorldToScreen);
}

/** App wrapper hosting the lazily loaded feature-owned Parametric Objects Addon session. */
export function useParamAddonSession(deps: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onStartBoxPreview?:
    ((motion: MotionProjectData, title: string) => Promise<void> | void) | undefined;
}) {
  const { runtime, doc, camera, viewport, showToast, onStartBoxPreview } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const core = useFeatureParamAddonSession({
    host,
    doc,
    loadModule: paramAddonLoader.load,
    onStartBoxPreview,
  });
  const renderOverlayWithProjector = useCallback(
    (render: (projectWorldToScreen: WorldToScreenProjector) => ReactElement | null) => (
      <ParamAddonLiveOverlayHost fallbackCamera={camera} viewport={viewport} render={render} />
    ),
    [camera, viewport],
  );

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'param-addon-session',
    featureId: 'param-addon',
    modeId: 'part',
    lazy: true,
    isActive: () => core.open,
  });

  const panelChrome = core.open ? (
    <Suspense fallback={null}>
      <LazyParamAddonPanel
        componentId={doc.activeComponentId}
        instances={doc.parametricObjects ?? []}
        initialDefinitionId={core.initialDefId}
        initialInstanceId={core.initialInstanceId}
        displayUnit={doc.units.displayUnit}
        viewport={viewport}
        renderOverlayWithProjector={renderOverlayWithProjector}
        onChangeDisplayUnit={core.onChangeDisplayUnit}
        animatingInstanceId={core.animatingInstanceId}
        onAnimateInstance={core.onAnimateInstance}
        onAnimatePlan={core.onAnimatePlan}
        onApplyPlan={core.onApplyPlan}
        onPreviewPlanChange={core.onPreviewPlanChange}
        ghostMeta={core.ghostMeta}
        onRemoveInstance={core.onRemoveInstance}
        onClose={core.closePanel}
      />
    </Suspense>
  ) : null;

  return {
    open: core.open,
    openPanel: core.openPanel,
    openBolt: core.openBolt,
    openNut: core.openNut,
    openBoltTool: core.openBoltTool,
    closePanel: core.closePanel,
    cancel: core.cancel,
    onAnimateInstance: core.onAnimateInstance,
    partMoreItem: core.partMoreItem,
    boltMoreItem: core.boltMoreItem,
    nutMoreItem: core.nutMoreItem,
    panelChrome,
  };
}

export type ParamAddonSession = ReturnType<typeof useParamAddonSession>;
