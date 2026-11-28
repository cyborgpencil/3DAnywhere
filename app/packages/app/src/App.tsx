import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactElement } from 'react';
import { attachCanvasInput } from '@3da/input';
import { AppShell } from '@3da/ui';
import type { PwaUpdateController } from './pwaUpdate';
import { createAppRuntime, type AppRuntime } from './runtime';
import { TestHarnessBridge } from './testHarness';

export type AppProps = {
  readonly controller: PwaUpdateController;
  readonly runtime?: AppRuntime | undefined;
  readonly enableTestHarness?: boolean | undefined;
};

/** Root React component wiring the UI shell, input layer, runtime, and PWA update controller. */
export function App({ controller, runtime, enableTestHarness }: AppProps): ReactElement {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const canvasRef = useRef<HTMLDivElement>(null);
  const activeRuntime = useMemo(
    () => runtime ?? createAppRuntime({ enableTestHarness }),
    [runtime, enableTestHarness],
  );

  useEffect(() => {
    controller.start();
  }, [controller]);

  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      return undefined;
    }
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      activeRuntime.setCanvasSize(rect.width, rect.height);
    }
    return attachCanvasInput({
      element: canvasEl,
      normalizer: activeRuntime.normalizer,
      onIntent: activeRuntime.dispatchIntent,
      keyTarget: window,
      onPointerFrame: (nextRect) => {
        if (nextRect.width > 0 && nextRect.height > 0) {
          activeRuntime.setCanvasSize(nextRect.width, nextRect.height);
        }
      },
    });
  }, [activeRuntime]);

  return (
    <AppShell
      canvasRef={canvasRef}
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
