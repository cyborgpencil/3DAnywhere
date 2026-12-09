import type { CameraState, NodeId } from '@3da/core';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import type { PatternSession } from '../pattern/usePatternSession';
import { useSplitFor } from './splitWiring';
import type { SplitSession } from './useSplitSession';

/** Split wiring for the app controller: session hook, Extrude shortcut that cancels Split, UI mode. */
export function useSplitControllerFor(
  runtime: AppRuntime,
  doc: Parameters<typeof useSplitFor>[0]['doc'],
  modelUi: ModelWorkspace,
  outliner: OutlinerWorkspace,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  cancelMoveRef: { readonly current: () => boolean },
  cancelPatternRef?: { readonly current: () => boolean },
  camera?: CameraState,
  viewport?: { readonly width: number; readonly height: number },
): SplitSession {
  return useSplitFor({
    runtime,
    doc,
    modelUi,
    outliner,
    camera,
    viewport,
    showToast,
    startKernel: () => {
      void runtime.model.kernelHandle.init();
    },
    onBeforeOpen: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      runtime.toolManager.deactivate({ force: 'discard' });
      modelUi.cancelExtrude();
      modelUi.cancelRevolve();
      modelUi.booleanSession.cancelBoolean();
      modelUi.hole.cancelDraft();
      modelUi.fillet.cancelDraft();
      cancelPatternRef?.current();
      modelUi.moveGizmo.cancelMove();
      cancelMoveRef.current();
    },
  });
}

export function createExtrudeShortcutRunner(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  ui: {
    readonly pad: { readonly clearPad: () => void };
    readonly setOpenMenu: (value: 'none') => void;
  },
  cancelSplit: () => void,
  cancelPattern?: () => void,
): () => void {
  return () => {
    if (!modelUi.hasExtrudeProfile) return;
    runtime.idleNodeController.dismissPendingBlockedFix();
    ui.pad.clearPad();
    ui.setOpenMenu('none');
    cancelSplit();
    cancelPattern?.();
    modelUi.onExtrudeTap();
  };
}

export function resolveUiMode(
  activeSketchId: NodeId | null,
  modelUi: ModelWorkspace,
  split: SplitSession,
  pattern?: PatternSession,
): 'sketch' | 'part' {
  const modalOpen =
    modelUi.extrudeOpen ||
    modelUi.revolveOpen ||
    modelUi.booleanSession.open ||
    modelUi.holeOpen ||
    modelUi.fillet.draft !== null ||
    split.open ||
    Boolean(pattern?.open);
  return (activeSketchId !== null || modelUi.appMode === 'sketch') && !modalOpen
    ? 'sketch'
    : 'part';
}
