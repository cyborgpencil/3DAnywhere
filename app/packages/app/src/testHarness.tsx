import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react';
import {
  getFeatureFlagSnapshot,
  setDisplayUnitCommand,
  type CameraState,
  type DisplayUnit,
  type FeatureHostStats,
  type HistorySnapshot,
  type LeaveToolForce,
  type ProjectDocument,
} from '@3da/core';
import type { KernelSupervisorSnapshot } from '@3da/kernel';
import { getAppCrashLog, getAppDiagnosticsLogger, type SnapshotReason } from '@3da/io';
import { getImportedBodies } from './files/importRegistry';
import { toWorldSolids } from './model/partSketchInput';
import { loadRefSnapFeature } from './snap/refSnapLoader';
import { getRefSnapMatch } from './snap/refSnapStore';
import { getLoadedWorldView, loadWorldView } from './world/worldViewLoader';
import {
  cancelCameraAnimation,
  isCameraAnimating,
  subscribeCameraAnimation,
} from './cameraAnimation';
import {
  getCrashDiagnosticsState,
  resetCrashDiagnosticsStateForTest,
} from './errors/crashLogService';
import { clearAllForcedPanelCrashes, triggerPanelCrash } from './errors/panelCrashTrigger';
import { setSimulatedError, type SimulatedErrorKind } from './errors/errorsBus';
import { setSimulatedUpdateAvailable } from './settings/settingsBus';
import type { AppRuntime, ResetForTestOptions } from './runtime';
import {
  buildHarnessOverlayAnchors,
  summarizeLaunch,
  summarizeModelRebuild,
} from './testHarnessOverlays';
import { useLegacyOrImperativeCamera } from './camera/useCameraSelectors';
import {
  buildImperativeCameraStatsJson,
  useImperativeHarnessSync,
} from './camera/useImperativeHarnessSync';

export type TestUniversalSnapTargetSnapshot = {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly featureId: string | null;
  readonly faceId?: number | undefined;
  readonly quadrant?: string | undefined;
  readonly normal?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly worldMm: { readonly x: number; readonly y: number; readonly z: number };
  readonly circleAxisU?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly circleAxisV?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly circleCenterMm?:
    { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly crossSection?:
    | {
        readonly shape: 'circle' | 'rect';
        readonly centerMm: { readonly x: number; readonly y: number; readonly z: number };
        readonly axisU: { readonly x: number; readonly y: number; readonly z: number };
        readonly axisV: { readonly x: number; readonly y: number; readonly z: number };
        readonly halfU: number;
        readonly halfV: number;
      }
    | undefined;
  readonly screen: { readonly x: number; readonly y: number; readonly visible: boolean };
};

export type LiveTestHookHandle = {
  readonly enabled: true;
  readonly flag: '3da-test';
  readonly readDocument: () => ProjectDocument;
  readonly getActiveUniversalSnap?: () => ReturnType<typeof getRefSnapMatch>;
  readonly queryUniversalSnapTargets?: () => Promise<readonly TestUniversalSnapTargetSnapshot[]>;
  readonly readState: () => {
    readonly camera: ReturnType<AppRuntime['store']['getCamera']>;
    readonly cameraAnimating: boolean;
    readonly viewport: ReturnType<AppRuntime['getCanvasSize']>;
    readonly tool: ReturnType<AppRuntime['toolManager']['getSnapshot']>;
    readonly launch: {
      readonly status: ReturnType<AppRuntime['launch']['getSnapshot']>['status'];
      readonly activeProjectId: string | null;
      readonly hasRecovery: boolean;
      readonly persisted: boolean | null;
    };
    readonly solver: ReturnType<AppRuntime['getSolverState']>;
    readonly history: HistorySnapshot;
    readonly flagsFrozen: boolean;
    readonly bvhWorker?:
      | ReturnType<NonNullable<ReturnType<typeof getLoadedWorldView>>['getBvhWorkerStats']>
      | null
      | undefined;
    readonly kernelSupervisor?: KernelSupervisorSnapshot | undefined;
    readonly featureHost?: FeatureHostStats | undefined;
  };
};

declare global {
  interface Window {
    __3DA_TEST__?: LiveTestHookHandle | undefined;
  }
}

export const TEST_COMMAND_EVENT = '3da:test-command';

export type TestHarnessCommand =
  | ({ readonly type: 'reset' } & ResetForTestOptions)
  | { readonly type: 'activateTool'; readonly toolId: string; readonly force?: LeaveToolForce }
  | { readonly type: 'deactivateTool'; readonly force?: LeaveToolForce }
  | { readonly type: 'applyTool' }
  | { readonly type: 'cancelTool' }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'setCamera'; readonly camera: CameraState }
  | { readonly type: 'setDisplayUnit'; readonly unit: DisplayUnit; readonly precision?: number }
  | { readonly type: 'saveAcknowledged' }
  | { readonly type: 'flushSnapshot'; readonly reason?: SnapshotReason }
  | { readonly type: 'startKernel' }
  | { readonly type: 'refreshUniversalSnapTargets' }
  | { readonly type: 'refreshBvhStats' }
  | { readonly type: 'refreshCrashContainmentState' }
  | { readonly type: 'refreshKernelSupervisorState' }
  | { readonly type: 'refreshFeatureHostState' }
  | { readonly type: 'simulateKernelCrash'; readonly reason?: 'crash' | 'timeout' | undefined }
  | { readonly type: 'setKernelHeapThreshold'; readonly bytes: number }
  | {
      readonly type: 'simulateError';
      readonly kind: SimulatedErrorKind | 'clear';
      readonly message?: string | undefined;
      readonly fileName?: string | undefined;
      readonly featureLabel?: string | undefined;
    }
  | { readonly type: 'simulateUpdate'; readonly visible: boolean }
  | {
      readonly type: 'forcePanelCrash';
      readonly boundaryId: string;
      readonly message?: string | undefined;
    }
  | { readonly type: 'clearCrashLog' };

export type TestHarnessBridgeProps = {
  readonly runtime: AppRuntime;
};

function executeCommand(
  runtime: AppRuntime,
  cmd: TestHarnessCommand,
  onStorageActionDone: () => void,
): void {
  switch (cmd.type) {
    case 'reset':
      runtime.resetForTest(cmd);
      break;
    case 'activateTool':
      runtime.toolManager.activate(cmd.toolId, cmd.force ? { force: cmd.force } : undefined);
      break;
    case 'deactivateTool':
      runtime.toolManager.deactivate(cmd.force ? { force: cmd.force } : undefined);
      break;
    case 'applyTool':
      runtime.toolManager.apply();
      break;
    case 'cancelTool':
      runtime.toolManager.cancel();
      break;
    case 'undo':
      runtime.toolManager.stepBack();
      break;
    case 'redo':
      runtime.toolManager.stepForward();
      break;
    case 'setCamera':
      cancelCameraAnimation();
      runtime.clearSnapTempGrid();
      runtime.setLockedFace(null);
      runtime.store.setCamera(cmd.camera);
      runtime.store.flushCameraNotifications();
      break;
    case 'setDisplayUnit':
      runtime.store.dispatch(setDisplayUnitCommand(cmd.unit, cmd.precision));
      break;
    case 'saveAcknowledged':
      void runtime.launch.saveBeforeReload().then(onStorageActionDone);
      break;
    case 'flushSnapshot':
      void runtime.launch.flushAutosave(cmd.reason).then(onStorageActionDone);
      break;
    case 'startKernel':
      void runtime.model.kernelHandle.init();
      break;
    case 'simulateError':
      if (cmd.kind !== 'clear' && cmd.message) {
        getAppDiagnosticsLogger().log('error', cmd.kind, cmd.message);
      }
      setSimulatedError(cmd.kind, {
        message: cmd.message,
        fileName: cmd.fileName,
        featureLabel: cmd.featureLabel,
      });
      break;
    case 'simulateUpdate':
      setSimulatedUpdateAvailable(cmd.visible);
      break;
    case 'forcePanelCrash':
      triggerPanelCrash(cmd.boundaryId, cmd.message);
      break;
    case 'clearCrashLog':
      clearAllForcedPanelCrashes();
      resetCrashDiagnosticsStateForTest();
      void getAppCrashLog().clear();
      break;
    case 'simulateKernelCrash':
      void runtime.model.kernelHandle.simulateCrash?.(cmd.reason);
      break;
    case 'setKernelHeapThreshold':
      runtime.model.kernelHandle.setHeapRecycleThresholdBytes?.(cmd.bytes);
      break;
  }
}

function summarizeIdleDrag(idleNode: ReturnType<AppRuntime['idleNodeController']['getSnapshot']>) {
  return {
    dragging: idleNode.dragState !== null,
    pointId: idleNode.dragState?.pointId ?? null,
    targetMm: idleNode.dragState?.targetMm ?? null,
    reachedMm: idleNode.dragState?.currentMm ?? null,
    blocked: idleNode.dragState?.blocked ?? false,
    blockerIds: idleNode.dragState?.blockerIds ?? [],
    lastOutcome: idleNode.lastOutcome
      ? {
          kind: idleNode.lastOutcome.kind,
          closedShape: idleNode.lastOutcome.closedShape,
          blocked: idleNode.lastOutcome.blocked,
          blockerIds: idleNode.lastOutcome.blockerIds,
          reachedMm: idleNode.lastOutcome.reachedMm,
          targetMm: idleNode.lastOutcome.targetMm,
        }
      : null,
    pendingBlockedFix: idleNode.pendingBlockedFix
      ? {
          sketchId: idleNode.pendingBlockedFix.sketchId,
          pointId: idleNode.pendingBlockedFix.pointId,
          blockerIds: idleNode.pendingBlockedFix.blockerIds,
          reachedMm: idleNode.pendingBlockedFix.reachedMm,
          targetMm: idleNode.pendingBlockedFix.targetMm,
        }
      : null,
  };
}

async function collectSnapTargetSnapshots(
  runtime: AppRuntime,
): Promise<readonly TestUniversalSnapTargetSnapshot[]> {
  const [refSnapMod, worldView] = await Promise.all([loadRefSnapFeature(), loadWorldView()]);
  const doc = runtime.store.getDocument();
  const solids = toWorldSolids(doc, runtime.model.rebuild.getMeshes(), false, getImportedBodies());
  const camera = runtime.store.getCamera();
  const viewport = runtime.getCanvasSize();
  return refSnapMod.collectUniversalSnapTargets(solids).map((target) => ({
    id: target.id,
    kind: target.kind,
    label: target.label,
    featureId: target.featureId,
    faceId: target.faceId,
    quadrant: target.quadrant,
    normal: target.normal,
    worldMm: target.worldMm,
    circleAxisU: target.circleAxisU,
    circleAxisV: target.circleAxisV,
    circleCenterMm: target.circleCenterMm,
    crossSection: target.crossSection,
    screen: worldView.projectWorldToScreen(target.worldMm, camera, viewport),
  }));
}

function useLiveTestHook(
  runtime: AppRuntime,
  onStorageActionDone: () => void,
  onRefreshSnapTargets: () => void,
  onRefreshBvhStats: () => void,
  onRefreshCrashState: () => void,
  onRefreshKernelSupervisor: () => void,
  onRefreshFeatureHost: () => void,
): void {
  useEffect(() => {
    const handle: LiveTestHookHandle = Object.freeze({
      enabled: true as const,
      flag: '3da-test' as const,
      readDocument: () => runtime.store.getSnapshot(),
      getActiveUniversalSnap: () => getRefSnapMatch(),
      queryUniversalSnapTargets: () => collectSnapTargetSnapshots(runtime),
      readState: () =>
        Object.freeze({
          camera: runtime.store.getCamera(),
          cameraAnimating: isCameraAnimating(),
          viewport: runtime.getCanvasSize(),
          tool: runtime.toolManager.getSnapshot(),
          launch: Object.freeze(summarizeLaunch(runtime.launch.getSnapshot())),
          solver: runtime.getSolverState(),
          history: runtime.store.getHistorySnapshot(),
          flagsFrozen: Object.isFrozen(getFeatureFlagSnapshot()),
          bvhWorker: getLoadedWorldView()?.getBvhWorkerStats(true) ?? null,
          kernelSupervisor: runtime.model.kernelHandle.getSupervisorSnapshot(),
          featureHost: Object.freeze(runtime.featureHostRegistry.getStats()),
        }),
    });
    window.__3DA_TEST__ = handle;
    return () => {
      if (window.__3DA_TEST__ === handle) {
        delete window.__3DA_TEST__;
      }
    };
  }, [runtime]);

  useEffect(() => {
    const onCommand = (event: Event): void => {
      if (event instanceof CustomEvent && event.detail && typeof event.detail === 'object') {
        const detail = event.detail as TestHarnessCommand;
        if (detail.type === 'refreshUniversalSnapTargets') {
          onRefreshSnapTargets();
          return;
        }
        if (detail.type === 'refreshBvhStats') {
          onRefreshBvhStats();
          return;
        }
        if (detail.type === 'refreshCrashContainmentState') {
          onRefreshCrashState();
          return;
        }
        if (detail.type === 'refreshKernelSupervisorState') {
          onRefreshKernelSupervisor();
          return;
        }
        if (detail.type === 'refreshFeatureHostState') {
          onRefreshFeatureHost();
          return;
        }
        executeCommand(runtime, detail, onStorageActionDone);
      }
    };
    window.addEventListener(TEST_COMMAND_EVENT, onCommand);
    return () => {
      window.removeEventListener(TEST_COMMAND_EVENT, onCommand);
    };
  }, [
    runtime,
    onStorageActionDone,
    onRefreshSnapTargets,
    onRefreshBvhStats,
    onRefreshCrashState,
    onRefreshKernelSupervisor,
    onRefreshFeatureHost,
  ]);
}

function useTestBridgeAsyncState(runtime: AppRuntime) {
  const [storageActionCount, setStorageActionCount] = useState(0);
  const [snapTargets, setSnapTargets] = useState<readonly TestUniversalSnapTargetSnapshot[]>([]);
  const [snapTargetsSeq, setSnapTargetsSeq] = useState(0);
  const [bvhStatsSeq, setBvhStatsSeq] = useState(0);
  const [crashState, setCrashState] = useState<Awaited<
    ReturnType<typeof getCrashDiagnosticsState>
  > | null>(null);
  const [crashStateSeq, setCrashStateSeq] = useState(0);
  const [kernelSupSeq, setKernelSupSeq] = useState(0);
  const [featureHostSeq, setFeatureHostSeq] = useState(0);
  const bumpStorageCount = useCallback(() => {
    setStorageActionCount((prev) => prev + 1);
  }, []);
  const refreshSnapTargets = useCallback(() => {
    void collectSnapTargetSnapshots(runtime).then((items) => {
      setSnapTargets(items);
      setSnapTargetsSeq((prev) => prev + 1);
    });
  }, [runtime]);
  const refreshBvhStats = useCallback(() => {
    setBvhStatsSeq((prev) => prev + 1);
  }, []);
  const refreshCrashState = useCallback(() => {
    void getCrashDiagnosticsState().then((next) => {
      setCrashState(next);
      setCrashStateSeq((prev) => prev + 1);
    });
  }, []);
  const refreshKernelSupervisor = useCallback(() => {
    setKernelSupSeq((prev) => prev + 1);
  }, []);
  const refreshFeatureHost = useCallback(() => {
    setFeatureHostSeq((prev) => prev + 1);
  }, []);
  useLiveTestHook(
    runtime,
    bumpStorageCount,
    refreshSnapTargets,
    refreshBvhStats,
    refreshCrashState,
    refreshKernelSupervisor,
    refreshFeatureHost,
  );
  return {
    storageActionCount,
    snapTargets,
    snapTargetsSeq,
    bvhStatsSeq,
    crashState,
    crashStateSeq,
    kernelSupSeq,
    featureHostSeq,
  };
}

function useTestHarnessBridgeState(runtime: AppRuntime) {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getSnapshot);
  const camera = useLegacyOrImperativeCamera(runtime);
  const cameraAnimating = useSyncExternalStore(subscribeCameraAnimation, isCameraAnimating);
  const viewport = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const idleNode = useSyncExternalStore(
    runtime.idleNodeController.subscribe,
    runtime.idleNodeController.getSnapshot,
  );
  const tool = useSyncExternalStore(runtime.toolManager.subscribe, runtime.toolManager.getSnapshot);
  const counts = useSyncExternalStore(runtime.subscribeCounts, runtime.getHarnessCounts);
  const launchState = useSyncExternalStore(runtime.launch.subscribe, runtime.launch.getSnapshot);
  const solverState = useSyncExternalStore(runtime.subscribeSolverState, runtime.getSolverState);
  const lastRebuild = useSyncExternalStore(
    runtime.model.rebuild.subscribe,
    runtime.model.rebuild.getLastResult,
  );
  const kernelSupervisor = useSyncExternalStore(
    runtime.model.kernelHandle.subscribe,
    runtime.model.kernelHandle.getSupervisorSnapshot,
  );
  const sketchSelection = useSyncExternalStore(
    runtime.sketchSelection.subscribe,
    runtime.sketchSelection.getSnapshot,
  );
  const asyncState = useTestBridgeAsyncState(runtime);
  const stateWithoutCamera = {
    cameraAnimating,
    viewport,
    tool,
    counts,
    launch: summarizeLaunch(launchState),
    solver: solverState,
    idleDrag: summarizeIdleDrag(idleNode),
    sketchSelection: { entityIds: sketchSelection.entityIds },
    model: summarizeModelRebuild(lastRebuild),
    history: runtime.store.getHistorySnapshot(),
    flagsFrozen: Object.isFrozen(getFeatureFlagSnapshot()),
    storageActionCount: asyncState.storageActionCount,
  };
  return {
    doc,
    camera,
    viewport,
    idleNode,
    kernelSupervisor,
    asyncState,
    stateWithoutCamera,
  };
}

/** Lazy dev/test-only bridge exposing read-only state and command events (`?3da-test=1` on live). */
export function TestHarnessBridge({ runtime }: TestHarnessBridgeProps): ReactElement {
  const { doc, camera, viewport, idleNode, kernelSupervisor, asyncState, stateWithoutCamera } =
    useTestHarnessBridgeState(runtime);
  const bvhStats = getLoadedWorldView()?.getBvhWorkerStats(true) ?? null;
  const harnessRef = useRef<HTMLPreElement | null>(null);
  const statsRef = useRef<HTMLPreElement | null>(null);
  useImperativeHarnessSync({
    runtime,
    harnessRef,
    statsRef,
    stateWithoutCamera,
    selectedPointId: idleNode.selectedPointId,
  });

  return (
    <div hidden>
      <pre data-testid="test-document-state">{JSON.stringify(doc)}</pre>
      <pre data-testid="test-universal-snap-targets" data-seq={asyncState.snapTargetsSeq}>
        {JSON.stringify(asyncState.snapTargets)}
      </pre>
      <pre data-testid="test-bvh-worker-stats" data-seq={asyncState.bvhStatsSeq}>
        {JSON.stringify(bvhStats)}
      </pre>
      <pre data-testid="test-crash-containment-state" data-seq={asyncState.crashStateSeq}>
        {JSON.stringify(asyncState.crashState)}
      </pre>
      <pre data-testid="test-kernel-supervisor-state" data-seq={asyncState.kernelSupSeq}>
        {JSON.stringify(kernelSupervisor)}
      </pre>
      <pre data-testid="test-feature-host-state" data-seq={asyncState.featureHostSeq}>
        {JSON.stringify(runtime.featureHostRegistry.getStats())}
      </pre>
      <pre ref={statsRef} data-testid="test-imperative-camera-stats">
        {buildImperativeCameraStatsJson(runtime)}
      </pre>
      <pre ref={harnessRef} data-testid="test-harness-state">
        {JSON.stringify({
          ...stateWithoutCamera,
          camera,
          overlays: buildHarnessOverlayAnchors(doc, camera, viewport, idleNode.selectedPointId),
        })}
      </pre>
    </div>
  );
}
