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
import { getScanRecordForNode, setScanPreviewOverlay } from './scanRegistry';
import { commitSurfaceMeshBodyDynamic } from './scanSurfaceBridge';
import { setScanSurfaceOverlayState } from './scanSurfaceOverlayStore';
import { withScanModeScreenProps, type ScanModeSessionDeps } from './scanSessionHandlers';
import {
  applyScanCloudUpdate,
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

/** App wrapper hosting the lazily loaded feature-owned Scan Mode (`Alt+5`) session. */
export function useScanModeSession(deps: ScanModeSessionDeps) {
  const { runtime, doc, showToast, onExitToSketch } = deps;
  const host = useAppFeatureHost({ runtime, showToast });
  const loadedRef = useMemo<{ current: ScanModeFeatureModule | null }>(
    () => ({ current: getLoadedScanModeFeature() }),
    [],
  );
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const onExitToSketchRef = useRef(onExitToSketch);
  onExitToSketchRef.current = onExitToSketch;

  const loadFeature = useCallback(() => resolveLoadedScanFeature(loadedRef), [loadedRef]);
  const getLoadedFeature = useCallback(() => getLoadedScanModeFeature(), []);

  const state = useScanSessionState({
    doc,
    loadFeature,
    getLoadedFeature,
  });
  const worldClouds = useScanWorldClouds(doc, state.active);
  const runner = useScanWorkerRunner(
    runtime,
    () => resolveLoadedScanFeature(loadedRef) as Promise<ScanModeFeatureModule>,
    showToast,
  );

  const bridge = useMemo<ScanSessionBridge>(
    () => ({
      getScanRecord: (scan) => getScanRecordForNode(scan),
      setPreviewOverlay: (overlay) => {
        setScanPreviewOverlay(overlay);
      },
      setSurfaceOverlay: (overlay) => {
        setScanSurfaceOverlayState(overlay);
      },
      commitSurfaceMeshBody: (name, mesh, existingBodyId) =>
        commitSurfaceMeshBodyDynamic(runtime, name, mesh, existingBodyId),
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
