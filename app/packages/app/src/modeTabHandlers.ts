import { useCallback } from 'react';
import { setActiveComponentCommand, type NodeId } from '@3da/core';
import type { BottomTabItem, OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from './model/useModelWorkspace';
import type { OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  activatePartMode,
  activateSketchView,
  resolveSketchToReopen,
} from './sketchControllerHelpers';
import type { useStep2Controller } from './useStep2Controller';

type ModeUi = {
  readonly pad: { readonly clearPad: () => void };
  readonly setOpenMenu: (menu: OpenMenuKind) => void;
  readonly handlers: { readonly requestLeaveOrSwitch: (toolId: string | null) => void };
};

function cancelActivePartTools(modelUi: ModelWorkspace): void {
  modelUi.cancelExtrude();
  modelUi.cancelRevolve();
  modelUi.booleanSession.cancelBoolean();
  modelUi.hole.cancelDraft();
  modelUi.fillet.cancelDraft();
  modelUi.moveGizmo.cancelMove();
}

function clearTransientSessions(
  runtime: AppRuntime,
  ui: ModeUi,
  step2: ReturnType<typeof useStep2Controller>,
  cancelMove: () => boolean,
  cancelSplit?: () => boolean,
  cancelPattern?: () => boolean,
  cancelHatch?: () => boolean,
  cancelMeasure?: () => boolean,
): void {
  runtime.idleNodeController.dismissPendingBlockedFix();
  ui.pad.clearPad();
  cancelMove();
  cancelSplit?.();
  cancelPattern?.();
  cancelHatch?.();
  cancelMeasure?.();
  step2.cancelEditDimension();
  step2.clearSelection();
}

/** Sketch / Part mode switches and the bottom-tab handler. */
export function useModeAndTabHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ModeUi;
  readonly cancelMove: () => boolean;
  readonly cancelSplit?: (() => boolean) | undefined;
  readonly cancelPattern?: (() => boolean) | undefined;
  readonly cancelHatch?: (() => boolean) | undefined;
  readonly cancelMeasure?: (() => boolean) | undefined;
  readonly lastEditedRef: {
    readonly current: { readonly docId: NodeId; readonly sketchId: NodeId | null };
  };
}) {
  const {
    runtime,
    modelUi,
    outliner,
    step2,
    ui,
    cancelMove,
    cancelSplit,
    cancelPattern,
    cancelHatch,
    cancelMeasure,
    lastEditedRef,
  } = deps;

  const clearAll = useCallback(() => {
    clearTransientSessions(
      runtime,
      ui,
      step2,
      cancelMove,
      cancelSplit,
      cancelPattern,
      cancelHatch,
      cancelMeasure,
    );
  }, [cancelHatch, cancelMeasure, cancelMove, cancelPattern, cancelSplit, runtime, step2, ui]);

  const onSelectModePart = useCallback(() => {
    clearAll();
    ui.setOpenMenu('none');
    activatePartMode(runtime);
    modelUi.setAppMode('model');
  }, [clearAll, modelUi, runtime, ui]);

  const onSelectModeSketch = useCallback(() => {
    clearAll();
    cancelActivePartTools(modelUi);
    ui.setOpenMenu('none');
    const target = resolveSketchToReopen(runtime, outliner.selectedSketchId, lastEditedRef.current);
    if (target) {
      activateSketchView(runtime, target);
      modelUi.setAppMode('sketch');
    } else {
      ui.setOpenMenu('new-sketch');
    }
  }, [clearAll, lastEditedRef, modelUi, outliner.selectedSketchId, runtime, ui]);

  const onSelectIdle = useCallback(() => {
    clearAll();
    cancelActivePartTools(modelUi);
    ui.handlers.requestLeaveOrSwitch(null);
  }, [clearAll, modelUi, ui]);

  const onSelectBottomTab = useCallback(
    (tab: BottomTabItem) => {
      if (tab.kind === 'sketch') {
        onSelectModeSketch();
        return;
      }
      if (tab.id !== runtime.store.getDocument().activeComponentId) {
        runtime.store.dispatch(setActiveComponentCommand(tab.id));
      }
      onSelectModePart();
    },
    [onSelectModePart, onSelectModeSketch, runtime],
  );

  return { onSelectModePart, onSelectModeSketch, onSelectIdle, onSelectBottomTab };
}
