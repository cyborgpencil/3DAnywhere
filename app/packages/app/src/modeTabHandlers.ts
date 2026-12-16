import { useCallback } from 'react';
import {
  isFeatureEnabled,
  setActiveComponentCommand,
  setActiveSketchCommand,
  type ModeId,
  type NodeId,
} from '@3da/core';
import type { BottomTabItem, OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from './model/useModelWorkspace';
import { loadModeModule } from './modes/registry';
import type { OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import { autoSendFinishedSketchTo2D } from './draw/drawLayersState';
import { activatePartMode, activateSketchView } from './sketchControllerHelpers';
import type { useStep2Controller } from './useStep2Controller';
import { loadWorldView } from './world/worldViewLoader';

export type ModeUi = {
  readonly pad: { readonly clearPad: () => void };
  readonly openMenu: OpenMenuKind;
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

function switchToRegisteredMode(
  id: ModeId,
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  ui: ModeUi,
  clearAll: () => void,
  handlers: {
    readonly sketch: () => void;
    readonly part: () => void;
    readonly onEnterMode?: ((id: ModeId) => void) | undefined;
  },
): void {
  if (id === 'sketch' || id === 'draw') {
    handlers.sketch();
    return;
  }
  if (id === 'part') {
    handlers.part();
    return;
  }
  clearAll();
  cancelActivePartTools(modelUi);
  runtime.modeHost.cancelActive(id);
  ui.setOpenMenu('none');
  void loadModeModule(id);
  handlers.onEnterMode?.(id);
}

type ModeAndTabDeps = {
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
  readonly onEnterMode?: ((id: ModeId) => void) | undefined;
};

function prepareSketchEntry(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  ui: ModeUi,
  clearAll: () => void,
): void {
  clearAll();
  cancelActivePartTools(modelUi);
  runtime.modeHost.cancelActive('sketch');
  ui.setOpenMenu('none');
  void loadModeModule(isFeatureEnabled('drawMode') ? 'draw' : 'sketch');
}

function applyBottomTabSelection(
  runtime: AppRuntime,
  tab: BottomTabItem,
  openSketchById: (id: NodeId) => void,
  onSelectModePart: () => void,
): void {
  if (tab.kind === 'sketch') {
    openSketchById(tab.id);
    return;
  }
  if (tab.id !== runtime.store.getDocument().activeComponentId) {
    runtime.store.applyTransient(setActiveComponentCommand(tab.id));
  }
  onSelectModePart();
}

function enterSketchAnywhereTool(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  ui: ModeUi,
  clearAll: () => void,
  toolId: string,
): void {
  prepareSketchEntry(runtime, modelUi, ui, clearAll);
  void loadWorldView().catch(() => undefined);
  autoSendFinishedSketchTo2D(runtime, undefined, { transient: true });
  if (runtime.store.getDocument().activeSketchId !== null) {
    runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  modelUi.setAppMode('sketch');
  ui.handlers.requestLeaveOrSwitch(toolId);
}

/** Sketch / Part mode switches and the bottom-tab handler. */
export function useModeAndTabHandlers(deps: ModeAndTabDeps) {
  const { runtime, modelUi, step2, ui, cancelMove, onEnterMode } = deps;
  const { cancelSplit, cancelPattern, cancelHatch, cancelMeasure } = deps;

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
    runtime.modeHost.cancelActive('part');
    ui.setOpenMenu('none');
    void loadModeModule('part');
    activatePartMode(runtime);
    modelUi.setAppMode('model');
  }, [clearAll, modelUi, runtime, ui]);

  const openSketchById = useCallback(
    (sketchId: NodeId) => {
      prepareSketchEntry(runtime, modelUi, ui, clearAll);
      activateSketchView(runtime, sketchId);
      modelUi.setAppMode('sketch');
    },
    [clearAll, modelUi, runtime, ui],
  );

  const onSelectModeSketch = useCallback(() => {
    prepareSketchEntry(runtime, modelUi, ui, clearAll);
    modelUi.setAppMode('sketch');
  }, [clearAll, modelUi, runtime, ui]);

  const startSketchAnywhereTool = useCallback(
    (toolId: string) => {
      enterSketchAnywhereTool(runtime, modelUi, ui, clearAll, toolId);
    },
    [clearAll, modelUi, runtime, ui],
  );

  const onSelectMode = useCallback(
    (id: ModeId) => {
      switchToRegisteredMode(id, runtime, modelUi, ui, clearAll, {
        sketch: onSelectModeSketch,
        part: onSelectModePart,
        onEnterMode,
      });
    },
    [clearAll, modelUi, onEnterMode, onSelectModePart, onSelectModeSketch, runtime, ui],
  );
  const onSelectIdle = useCallback(() => {
    clearAll();
    cancelActivePartTools(modelUi);
    ui.handlers.requestLeaveOrSwitch(null);
  }, [clearAll, modelUi, ui]);
  const onSelectBottomTab = useCallback(
    (tab: BottomTabItem) => {
      applyBottomTabSelection(runtime, tab, openSketchById, onSelectModePart);
    },
    [onSelectModePart, openSketchById, runtime],
  );
  return {
    onSelectMode,
    onSelectModePart,
    onSelectModeSketch,
    startSketchAnywhereTool,
    openSketchById,
    onSelectIdle,
    onSelectBottomTab,
  };
}
