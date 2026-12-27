import { createElement, useCallback, useMemo, useRef } from 'react';
import {
  useScanModeSession as useFeatureScanModeSession,
  useScanSessionState,
  type ScanModeFeatureApi,
  type ScanSessionBridge,
} from '../../../features/scan-mode/src/useScanModeSession';
import { requireLoadedFeature } from '../featureHost/createAppFeatureHost';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import { activateSketchView } from '../sketchControllerHelpers';
import { LazyScanChrome } from './LazyScanChrome';
import type { ScanModeFeatureModule } from './scanModeLoader';
import { getLoadedScanModeFeature, loadScanModeFeature } from './scanModeLoader';
import { listAnalysisSources } from './scanAnalysisBridge';
import { listFinishedPartCheckSources, zoomCameraToIssuePoint } from './scanValidateBridge';
import { getScanRecordForNode, setScanPreviewOverlay } from './scanRegistry';
import { commitSurfaceMeshBodyDynamic } from './scanSurfaceBridge';
import { setScanSurfaceOverlayState } from './scanSurfaceOverlayStore';
import { setScanSolidsOverlayState } from './scanSolidsOverlayStore';
import { resolvePlaneNodeFrame } from '../sketchProjection';
import { withScanModeScreenProps, type ScanModeSessionDeps } from './scanSessionHandlers';
import {
  applyScanCloudUpdate,
  commitDerivedScanNode,
  commitImportedScanNode,
  useScanWorkerRunner,
} from './scanSessionHelpers';
import { useScanWorldClouds } from './scanWorldClouds';

export { withScanModeScreenProps, type ScanModeSessionDeps };

async function resolveLoadedScanFeature(loadedRef: {
  current: ScanModeFeatureModule | null;
}): Promise<ScanModeFeatureApi> {
  if (loadedRef.current) return loadedRef.current;
  const loaded = await loadScanModeFeature();
  loadedRef.current = loaded;
  return loaded;
}

function createValidateBridgeSlice(
  runtime: ScanModeSessionDeps['runtime'],
  showToastRef: { current: ScanModeSessionDeps['showToast'] },
): Partial<ScanSessionBridge> {
  return {
    listFinishedPartCheckSources: () =>
      listFinishedPartCheckSources(runtime, runtime.store.getDocument()),
    zoomCameraToIssuePoint: (ptMm) => {
      zoomCameraToIssuePoint(runtime, ptMm);
    },
    rebuildFinishedPart: async () => !(await runtime.model.rebuild.rebuild()).error,
    exportFinishedPartFromScan: async (opts, mode) => {
      const { exportFinishedPartFromScan } = await import('./scanValidateExport');
      return exportFinishedPartFromScan(runtime, showToastRef.current, opts, mode);
    },
  };
}

function createScanSessionBridge(args: {
  readonly runtime: ScanModeSessionDeps['runtime'];
  readonly loadedRef: { current: ScanModeFeatureModule | null };
  readonly showToastRef: { current: ScanModeSessionDeps['showToast'] };
  readonly onExitToSketchRef: { current: ScanModeSessionDeps['onExitToSketch'] };
  readonly onOpenPartsToolRef: { current: ScanModeSessionDeps['onOpenPartsTool'] };
}): ScanSessionBridge {
  const { runtime, loadedRef, showToastRef, onExitToSketchRef, onOpenPartsToolRef } = args;
  return {
    getScanRecord: (scan) => getScanRecordForNode(scan),
    listAnalysisSources: () => listAnalysisSources(runtime, runtime.store.getDocument()),
    ...createValidateBridgeSlice(runtime, showToastRef),
    setPreviewOverlay: (overlay) => {
      setScanPreviewOverlay(overlay);
    },
    setSurfaceOverlay: (overlay) => {
      setScanSurfaceOverlayState(overlay);
    },
    setSolidsOverlay: (overlay) => {
      setScanSolidsOverlayState(overlay);
    },
    resolvePlaneFrame: (planeId) => {
      const frame = resolvePlaneNodeFrame(
        runtime.store.getDocument(),
        planeId,
        runtime.model.rebuild.getLastResult(),
      );
      return {
        origin: frame.origin,
        xAxis: frame.xAxis,
        yAxis: frame.yAxis,
        normal: frame.normal,
      };
    },
    executeHybridBoolean: async (req, onProgress) => {
      const { executeHybridBooleanDynamic } = await import('./scanSolidsBridge');
      return executeHybridBooleanDynamic(runtime, req, onProgress);
    },
    cancelHybridBoolean: () => {
      void import('./scanSolidsBridge').then((m) => {
        m.cancelActiveHybridBooleanJob();
      });
    },
    openPartsTool: (tool) => {
      onOpenPartsToolRef.current?.(tool);
    },
    commitSurfaceMeshBody: (name, mesh, existingBodyId) =>
      commitSurfaceMeshBodyDynamic(runtime, name, mesh, existingBodyId),
    commitDerivedScan: (name, cloud) => {
      const full = requireLoadedFeature(
        loadedRef.current ?? getLoadedScanModeFeature(),
        'Scan Mode',
      );
      return commitDerivedScanNode(runtime, full, name, cloud);
    },
    commitImportedScan: (_mod, fileName, res, rawOriginalBytes) => {
      const full = requireLoadedFeature(
        loadedRef.current ?? getLoadedScanModeFeature(),
        'Scan Mode',
      );
      return commitImportedScanNode(runtime, full, fileName, res, rawOriginalBytes);
    },
    applyCloudUpdate: (_mod, scan, cloud, patch, label, toast) => {
      const full = requireLoadedFeature(
        loadedRef.current ?? getLoadedScanModeFeature(),
        'Scan Mode',
      );
      applyScanCloudUpdate(runtime, full, scan, cloud, patch, label, toast, showToastRef.current);
    },
    exportScanAsMeshFile: async (cloud, scanName, fmt) => {
      const { exportScanAsMeshFile } = await import('./scanExport');
      return exportScanAsMeshFile(cloud, scanName, fmt);
    },
    exitToSketch: (sketchId) => {
      activateSketchView(runtime, sketchId);
      onExitToSketchRef.current(sketchId);
    },
  };
}

/** App wrapper hosting the lazily loaded feature-owned Scan Mode (`Alt+5`) session. */
export function useScanModeSession(deps: ScanModeSessionDeps) {
  const { runtime, doc, showToast, onExitToSketch, onOpenPartsTool } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const loadedRef = useMemo<{ current: ScanModeFeatureModule | null }>(
    () => ({ current: getLoadedScanModeFeature() }),
    [],
  );
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const onExitToSketchRef = useRef(onExitToSketch);
  onExitToSketchRef.current = onExitToSketch;
  const onOpenPartsToolRef = useRef(onOpenPartsTool);
  onOpenPartsToolRef.current = onOpenPartsTool;

  const loadFeature = useCallback(() => resolveLoadedScanFeature(loadedRef), [loadedRef]);
  const getLoadedFeature = useCallback(() => getLoadedScanModeFeature(), []);
  const state = useScanSessionState({ doc, loadFeature, getLoadedFeature });
  const worldClouds = useScanWorldClouds(doc, state.active);
  const runner = useScanWorkerRunner(
    runtime,
    () => resolveLoadedScanFeature(loadedRef) as Promise<ScanModeFeatureModule>,
    showToast,
  );
  const bridge = useMemo<ScanSessionBridge>(
    () =>
      createScanSessionBridge({
        runtime,
        loadedRef,
        showToastRef,
        onExitToSketchRef,
        onOpenPartsToolRef,
      }),
    [loadedRef, runtime],
  );
  const core = useFeatureScanModeSession({ host, state, runner, bridge });
  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'scan-mode-session',
    featureId: 'scan-mode',
    modeId: 'scan',
    lazy: true,
    isActive: () => core.active,
  });
  const renderChrome = useCallback(
    () => (core.chromeProps ? createElement(LazyScanChrome, core.chromeProps) : null),
    [core.chromeProps],
  );
  return { ...core, worldClouds, renderChrome };
}

export type ScanModeSession = ReturnType<typeof useScanModeSession>;
