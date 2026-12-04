import {
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
} from 'react';
import { attachCanvasInput } from '@3da/input';
import { attachSvgCanvasDrop } from './files/svgSession';
import { SketchScreen, type RecoveryPromptProps } from '@3da/ui';
import { scheduleHoleFeaturePreload } from './hole/holeFeatureLoader';
import { scheduleModelEnginePreload } from './model/modelEngineLoader';
import { scheduleBooleanFeaturePreload } from './boolean/booleanFeatureLoader';
import { scheduleFilletFeaturePreload } from './fillet/filletLoader';
import { scheduleSketchToolsPreload } from './sketch/lazySketchTools';
import { scheduleMoveFeaturePreload } from './move/moveFeatureLoader';
import { scheduleSplitFeaturePreload } from './split/splitFeatureLoader';
import { scheduleRevolveFeaturePreload } from './revolve/revolveLoader';
import { schedulePanelsPreload } from './panels/panelsLoader';
import { SketchScreenPanels } from './panels/SketchScreenPanels';
import type { PwaUpdateController } from './pwaUpdate';
import { createAppRuntime, type AppRuntime } from './runtime';
import { TestHarnessBridge } from './testHarness';
import { useSketchAppController } from './useSketchAppController';

export type AppProps = {
  readonly controller: PwaUpdateController;
  readonly runtime?: AppRuntime | undefined;
  readonly enableTestHarness?: boolean | undefined;
};

function formatSnapshotTime(createdAt: number): string {
  return new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function useCanvasWiring(canvasRef: RefObject<HTMLDivElement | null>, runtime: AppRuntime): void {
  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      return undefined;
    }
    const updateSize = (rect: DOMRect): void => {
      if (rect.width > 0 && rect.height > 0) {
        runtime.setCanvasSize(rect.width, rect.height);
      }
    };
    updateSize(canvasEl.getBoundingClientRect());

    const observer =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            updateSize(canvasEl.getBoundingClientRect());
          })
        : null;
    observer?.observe(canvasEl);

    const detach = attachCanvasInput({
      element: canvasEl,
      normalizer: runtime.normalizer,
      onIntent: runtime.dispatchIntent,
      keyTarget: window,
      onPointerFrame: updateSize,
      onDeviceChange: runtime.setLastInputDevice,
    });
    const detachDrop = attachSvgCanvasDrop(canvasEl);
    return () => {
      observer?.disconnect();
      detach();
      detachDrop();
    };
  }, [canvasRef, runtime]);
}

function buildRecoveryPromptProps(runtime: AppRuntime): RecoveryPromptProps {
  const launchState = runtime.launch.getSnapshot();
  return {
    visible: launchState.status === 'recovery-needed' && launchState.recovery !== null,
    projectName: launchState.recovery?.projectName ?? 'Project',
    snapshotTimeLabel: launchState.recovery
      ? formatSnapshotTime(launchState.recovery.snapshot.meta.createdAt)
      : undefined,
    isBusy: launchState.isResolvingRecovery,
    errorMessage: launchState.recoveryError,
    onRestore: () => {
      void runtime.launch.restoreRecovery();
    },
    onDiscard: () => {
      void runtime.launch.discardRecovery();
    },
  };
}

/** Root React component wiring the sketch screen UI, input layer, storage launch, and PWA update controller. */
/**
 * The e2e test harness only exists in dev, `--mode test` and Vitest builds, so a production build
 * drops it entirely (JS budget).
 */
const HARNESS_BUILD =
  import.meta.env.DEV || import.meta.env.MODE === 'test' || Boolean(import.meta.env.VITEST);

export function App({ controller, runtime, enableTestHarness }: AppProps): ReactElement {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const canvasRef = useRef<HTMLDivElement>(null);
  const activeRuntime = useMemo(
    () => runtime ?? createAppRuntime({ enableTestHarness }),
    [runtime, enableTestHarness],
  );
  const launchState = useSyncExternalStore(
    activeRuntime.launch.subscribe,
    activeRuntime.launch.getSnapshot,
  );
  const { viewChrome, ...sketchUiProps } = useSketchAppController(activeRuntime);

  useEffect(() => {
    controller.start();
  }, [controller]);

  useEffect(() => schedulePanelsPreload(), []);
  useEffect(() => scheduleMoveFeaturePreload(), []);
  useEffect(() => scheduleBooleanFeaturePreload(), []);
  useEffect(() => scheduleRevolveFeaturePreload(), []);
  useEffect(() => scheduleModelEnginePreload(), []);
  useEffect(() => scheduleHoleFeaturePreload(), []);
  useEffect(() => scheduleFilletFeaturePreload(), []);
  useEffect(() => scheduleSketchToolsPreload(), []);
  useEffect(() => scheduleSplitFeaturePreload(), []);

  useEffect(() => {
    activeRuntime.launch.connect();
    return () => {
      activeRuntime.launch.disconnect();
    };
  }, [activeRuntime]);

  useCanvasWiring(canvasRef, activeRuntime);

  return (
    <SketchScreen
      {...sketchUiProps}
      canvasRef={canvasRef}
      storageFullBanner={{
        visible: launchState.storageFull !== null,
        message: launchState.storageFull?.message ?? '',
        onDismiss: () => {
          activeRuntime.launch.dismissStorageFull();
        },
      }}
      recoveryPrompt={buildRecoveryPromptProps(activeRuntime)}
      updatePrompt={{
        visible: state.status === 'available' || state.status === 'applying',
        isApplying: state.status === 'applying',
        errorMessage: state.errorMessage,
        onAccept: () => {
          void controller.acceptUpdate();
        },
        onDismiss: () => {
          controller.dismissUpdate();
        },
      }}
      panelOverlays={<SketchScreenPanels {...sketchUiProps} />}
      extraChildren={
        <>
          {viewChrome}
          {HARNESS_BUILD && enableTestHarness ? (
            <TestHarnessBridge runtime={activeRuntime} />
          ) : null}
        </>
      }
    />
  );
}
