import { createElement, useMemo } from 'react';
import {
  useScanModeSession as useFeatureScanModeSession,
  useScanSessionState,
  type ScanModeFeatureApi,
  type ScanSessionBridge,
} from '../../../features/scan-mode/src/useScanModeSession';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import { activateSketchView } from '../sketchControllerHelpers';
import { LazyScanChrome } from './LazyScanChrome';
import type { ScanModeFeatureModule } from './scanModeLoader';
import { getLoadedScanModeFeature, loadScanModeFeature } from './scanModeLoader';
import { getScanRecordForNode, setScanPreviewOverlay } from './scanRegistry';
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

  const state = useScanSessionState({
    doc,
    loadFeature: () => resolveLoadedScanFeature(loadedRef),
    getLoadedFeature: () => getLoadedScanModeFeature(),
  });
  const worldClouds = useScanWorldClouds(doc);
  const runner = useScanWorkerRunner(
    runtime,
    () =>
      loadScanModeFeature().then((m) => {
        loadedRef.current = m;
        return m;
      }),
    showToast,
  );

  const bridge = useMemo<ScanSessionBridge>(
    () => ({
      getScanRecord: (scan) => getScanRecordForNode(scan),
      setPreviewOverlay: (overlay) => {
        setScanPreviewOverlay(overlay);
      },
      commitImportedScan: (_mod, fileName, res) => {
        const full = loadedRef.current ?? getLoadedScanModeFeature();
        if (!full) throw new Error('Scan Mode feature chunk is not loaded.');
        return commitImportedScanNode(runtime, full, fileName, res);
      },
      applyCloudUpdate: (_mod, scan, cloud, patch, label, toast) => {
        const full = loadedRef.current ?? getLoadedScanModeFeature();
        if (!full) throw new Error('Scan Mode feature chunk is not loaded.');
        applyScanCloudUpdate(runtime, full, scan, cloud, patch, label, toast, showToast);
      },
      exportScanAsMeshFile: async (cloud, scanName, fmt) => {
        const { exportScanAsMeshFile } = await import('./scanExport');
        return exportScanAsMeshFile(cloud, scanName, fmt);
      },
      exitToSketch: (sketchId) => {
        activateSketchView(runtime, sketchId);
        onExitToSketch(sketchId);
      },
      worldClouds,
      renderChrome: (props) => createElement(LazyScanChrome, props),
    }),
    [loadedRef, onExitToSketch, runtime, showToast, worldClouds],
  );

  const session = useFeatureScanModeSession({ host, state, runner, bridge });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'scan-mode-session',
    featureId: 'scan-mode',
    modeId: 'scan',
    lazy: true,
    isActive: () => session.active,
  });

  return session;
}

export type ScanModeSession = ReturnType<typeof useScanModeSession>;
