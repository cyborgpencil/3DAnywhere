import { useEffect, useSyncExternalStore, type ReactElement } from 'react';
import type { LeaveToolForce } from '@3da/core';
import type { AppRuntime, ResetForTestOptions } from './runtime';

export const TEST_COMMAND_EVENT = '3da:test-command';

export type TestHarnessCommand =
  | ({ readonly type: 'reset' } & ResetForTestOptions)
  | { readonly type: 'activateTool'; readonly toolId: string; readonly force?: LeaveToolForce }
  | { readonly type: 'deactivateTool'; readonly force?: LeaveToolForce }
  | { readonly type: 'applyTool' }
  | { readonly type: 'cancelTool' }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' };

export type TestHarnessBridgeProps = {
  readonly runtime: AppRuntime;
};

function executeCommand(runtime: AppRuntime, cmd: TestHarnessCommand): void {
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
  }
}

/** Test/dev-only bridge exposing serialized document state and command events without globals. */
export function TestHarnessBridge({ runtime }: TestHarnessBridgeProps): ReactElement {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getSnapshot);
  const camera = useSyncExternalStore(runtime.store.subscribeCamera, runtime.store.getCamera);
  const tool = useSyncExternalStore(runtime.toolManager.subscribe, runtime.toolManager.getSnapshot);
  const counts = useSyncExternalStore(runtime.subscribeCounts, runtime.getHarnessCounts);

  useEffect(() => {
    const onCommand = (event: Event): void => {
      if (event instanceof CustomEvent && event.detail && typeof event.detail === 'object') {
        executeCommand(runtime, event.detail as TestHarnessCommand);
      }
    };
    window.addEventListener(TEST_COMMAND_EVENT, onCommand);
    return () => {
      window.removeEventListener(TEST_COMMAND_EVENT, onCommand);
    };
  }, [runtime]);

  return (
    <div hidden>
      <pre data-testid="test-document-state">{JSON.stringify(doc)}</pre>
      <pre data-testid="test-harness-state">{JSON.stringify({ camera, tool, counts })}</pre>
    </div>
  );
}
