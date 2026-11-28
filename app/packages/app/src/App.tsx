import {
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactElement,
  type RefObject,
} from 'react';
import { attachCanvasInput } from '@3da/input';
import { AppShell, type RecoveryPromptProps } from '@3da/ui';
import type { PwaUpdateController } from './pwaUpdate';
import { createAppRuntime, type AppRuntime } from './runtime';
import { TestHarnessBridge } from './testHarness';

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
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      runtime.setCanvasSize(rect.width, rect.height);
    }
    return attachCanvasInput({
      element: canvasEl,
      normalizer: runtime.normalizer,
      onIntent: runtime.dispatchIntent,
      keyTarget: window,
      onPointerFrame: (nextRect) => {
        if (nextRect.width > 0 && nextRect.height > 0) {
          runtime.setCanvasSize(nextRect.width, nextRect.height);
        }
      },
    });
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

/** Root React component wiring the UI shell, input layer, storage launch, and PWA update controller. */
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

  useEffect(() => {
    controller.start();
  }, [controller]);

  useEffect(() => {
    activeRuntime.launch.connect();
    return () => {
      activeRuntime.launch.disconnect();
    };
  }, [activeRuntime]);

  useCanvasWiring(canvasRef, activeRuntime);

  return (
    <AppShell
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
    >
      {enableTestHarness ? <TestHarnessBridge runtime={activeRuntime} /> : null}
    </AppShell>
  );
}
