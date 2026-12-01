import { useCallback, useMemo, useRef, type ReactNode } from 'react';
import { setActiveComponentCommand, type Tool } from '@3da/core';
import {
  useBackNavigation,
  type BottomTabItem,
  type OpenMenuKind,
  type RailToolItem,
  type SketchScreenProps,
} from '@3da/ui';
import { formatViewLabel } from '../../features/view-cube/src/index';
import { useDeviceUiSettings } from './deviceUiSettings';
import { useProjectFiles } from './files/useProjectFiles';
import { composeModelScreenProps } from './model/composeModelScreen';
import { createExtrudeNumberPadBridge, isExtrudePadInvalid } from './model/extrudeNumberPad';
import { useModelWorkspace, type ModelWorkspace } from './model/useModelWorkspace';
import { useOutliner } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  activatePartMode,
  activateSketchView,
  buildBottomTabItems,
  buildPanelAndDialogProps,
  buildRailAndMenuCallbacks,
  createBackActionExecutor,
  resolveSketchToReopen,
  useIdleMergeToast,
  useLastEditedSketchTracker,
  useRuntimeSubscriptions,
  useToastNotifier,
  useUiOverlayState,
  type SketchToolHandlers,
} from './sketchControllerHelpers';
import { buildRailToolGroups, buildSketchViewportModel } from './sketchViewModel';
import {
  useNumberPadControls,
  useRuntimeActionHooks,
  type CustomNumberPadBridge,
  type PendingLeave,
} from './useSketchNumberPad';
import { useRailAndViewChrome } from './useSketchViewChrome';
import { useStep2Controller } from './useStep2Controller';

function formatApplyToast(label: string, isClosed: boolean, wasOver: boolean): string {
  if (wasOver) return `Reference · ${label} stays on`;
  if (isClosed) return `Applied · closed · ${label} stays on`;
  return `Applied · ${label} stays on`;
}

function useSketchToolHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setPendingLeave: (p: PendingLeave) => void;
}): SketchToolHandlers {
  const { runtime, pad, step2, showToast, setOpenMenu, setPendingLeave } = deps;

  const requestLeaveOrSwitch = useCallback(
    (nextToolId: string | null) => {
      pad.clearPad();
      step2.cancelEditDimension();
      step2.clearSelection();
      setOpenMenu('none');
      const targetId = runtime.toolManager.getActiveTool()?.id === nextToolId ? null : nextToolId;
      if (targetId !== null) runtime.idleNodeController.clearSelection();
      const res =
        targetId === null
          ? runtime.toolManager.deactivate()
          : runtime.toolManager.activate(targetId);
      if (res.status === 'needs-apply-or-discard') {
        setPendingLeave(
          targetId === null ? { kind: 'deactivate' } : { kind: 'activate', toolId: targetId },
        );
        return;
      }
    },
    [pad, runtime, setOpenMenu, setPendingLeave, step2],
  );

  const handleApply = useCallback(() => {
    pad.flushPad();
    const snap = runtime.toolManager.getSnapshot();
    if (snap.preview?.overConstraint) {
      showToast('Conflict · change value or Cancel', 'warn');
      return;
    }
    if (runtime.toolManager.apply()) {
      showToast(
        formatApplyToast(
          snap.activeToolLabel ?? 'Tool',
          Boolean(snap.preview?.closedPolygonMm),
          Boolean(snap.preview?.overConstraint),
        ),
      );
    }
  }, [pad, runtime, showToast]);

  return {
    requestLeaveOrSwitch,
    handleApply,
    handleCancel: useCallback(() => {
      pad.clearPad();
      runtime.toolManager.cancel();
    }, [pad, runtime]),
    handleUndo: useCallback(() => {
      pad.clearPad();
      runtime.toolManager.stepBack();
    }, [pad, runtime]),
    handleRedo: useCallback(() => {
      pad.clearPad();
      runtime.toolManager.stepForward();
    }, [pad, runtime]),
  };
}

function useUiBridgesAndBackNav(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly modelUi: ModelWorkspace;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
}) {
  const { runtime, rt, numericFieldKeys, step2, modelUi, showToast, uiState } = deps;
  const dimBridge = useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: step2.isEditingDimension,
      getSpec: step2.getEditDimFieldSpec,
      applyValue: step2.updateEditDimFieldValue,
    }),
    [step2.getEditDimFieldSpec, step2.isEditingDimension, step2.updateEditDimFieldValue],
  );
  const extrudeBridge = useMemo<CustomNumberPadBridge>(
    () =>
      createExtrudeNumberPadBridge({
        isOpen: () => modelUi.extrudeOpen,
        getDraft: () => modelUi.draft,
        isOpenSketch: () => modelUi.openSketch,
        getUnits: () => runtime.store.getDocument().units,
        updateDraft: modelUi.updateExtrudeDraft,
      }),
    [modelUi.draft, modelUi.extrudeOpen, modelUi.openSketch, modelUi.updateExtrudeDraft, runtime],
  );
  const pad = useNumberPadControls(runtime, numericFieldKeys, [dimBridge, extrudeBridge]);
  const handlers = useSketchToolHandlers({ runtime, pad, step2, showToast, ...uiState });
  const backNav = useBackNavigation({
    getState: () => ({
      leaveAppPromptOpen: uiState.leaveAppPromptOpen,
      leaveToolPromptOpen: uiState.pendingLeave !== null,
      numberPadOpen: pad.padState !== null,
      openMenu: uiState.openMenu,
      activeToolId: rt.toolSnapshot.activeToolId,
      canLeave: rt.toolSnapshot.canLeave,
    }),
    onAction: createBackActionExecutor(
      uiState.setLeaveAppPromptOpen,
      uiState.setPendingLeave,
      pad.clearPad,
      uiState.setOpenMenu,
      handlers.requestLeaveOrSwitch,
    ),
  });
  return { pad, handlers, backNav };
}

function useUiOverlayWiring(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  numericFieldKeys: readonly string[],
  step2: ReturnType<typeof useStep2Controller>,
  modelUi: ModelWorkspace,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  onExtrudeShortcut: () => void,
) {
  const uiState = useUiOverlayState();
  const { pad, handlers, backNav } = useUiBridgesAndBackNav({
    runtime,
    rt,
    activeTool,
    numericFieldKeys,
    step2,
    modelUi,
    showToast,
    uiState,
  });
  const extrudePadInvalid = isExtrudePadInvalid(pad.padState);
  useRuntimeActionHooks({
    runtime,
    activeTool,
    ...uiState,
    padOpen: pad.padState !== null,
    editingDimActive: step2.effectiveEditingDim !== null,
    extrudeOpen: modelUi.extrudeOpen,
    canApplyExtrude: modelUi.canApplyExtrude && !extrudePadInvalid,
    hasSelectedConstraint: step2.effectiveSelectedConstraintId !== null,
    clearPad: pad.clearPad,
    clearConstraintSelection: step2.clearSelection,
    deleteSelectedConstraint: step2.onDeleteSelectedConstraint,
    applyEditDimension: () => {
      pad.flushPad();
      step2.commitEditDimension();
    },
    cancelEditDimension: () => {
      pad.clearPad();
      step2.cancelEditDimension();
    },
    applyExtrude: () => {
      pad.flushPad();
      modelUi.applyExtrude();
    },
    cancelExtrude: () => {
      pad.clearPad();
      modelUi.cancelExtrude();
    },
    onExtrudeTap: onExtrudeShortcut,
    ...handlers,
  });
  return { ...uiState, pad, handlers, backNav };
}

function assembleSketchScreenProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly vm: ReturnType<typeof buildSketchViewportModel>;
  readonly visibleToolLabel: string | null;
  readonly leftTools: readonly RailToolItem[];
  readonly railCallbacks: ReturnType<typeof buildRailAndMenuCallbacks>;
  readonly chrome: ReturnType<typeof useRailAndViewChrome>;
  readonly uiMode: 'sketch' | 'part';
  readonly bottomTabs: readonly BottomTabItem[];
  readonly showSketchDimensions: boolean;
  readonly sizeScale: number;
  readonly snapStrengthPx: number;
  readonly onChangeSizeScale: (scale: number) => void;
  readonly onChangeSnapStrengthPx: (px: number) => void;
  readonly onSelectIdle: () => void;
  readonly onSelectModeSketch: () => void;
  readonly onSelectModePart: () => void;
  readonly onSelectBottomTab: (tab: BottomTabItem) => void;
}): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode } {
  return {
    viewport: deps.rt.viewport,
    projectName: deps.rt.doc.name,
    uiMode: deps.uiMode,
    viewLabel: formatViewLabel(deps.rt.camera),
    viewMode: deps.chrome.viewMode,
    activeToolId: deps.rt.toolSnapshot.activeToolId,
    activeToolLabel: deps.visibleToolLabel,
    hint: deps.vm.hint,
    toast: deps.toast,
    buttonHint: deps.ui.buttonHint,
    onButtonHint: deps.ui.setButtonHint,
    openMenu: deps.ui.openMenu,
    constraintIconsVisible: deps.step2.effectiveConstraintIconsVisible,
    constraintIconsForcedOn: deps.step2.constraintIconsForcedOn,
    leftTools: deps.leftTools,
    bottomTabs: deps.bottomTabs,
    showSketchDimensions: deps.showSketchDimensions,
    sizeScale: deps.sizeScale,
    snapStrengthPx: deps.snapStrengthPx,
    onChangeSizeScale: deps.onChangeSizeScale,
    onChangeSnapStrengthPx: deps.onChangeSnapStrengthPx,
    canUndo: deps.rt.history.sessionCanUndo || deps.rt.history.canUndo,
    canRedo: deps.rt.history.sessionCanRedo || deps.rt.history.canRedo,
    canExtrude: deps.vm.hasExtrudableGeometry,
    snapSettings: deps.rt.snapSettings,
    scene: deps.vm.scene,
    overlays: deps.vm.overlays,
    canvasUnderlay: deps.chrome.canvasUnderlay,
    viewChrome: deps.chrome.viewChrome,
    ...buildPanelAndDialogProps({
      runtime: deps.runtime,
      rt: deps.rt,
      activeTool: deps.activeTool,
      numericFieldKeys: deps.numericFieldKeys,
      step2: deps.step2,
      ...deps.ui,
    }),
    ...deps.railCallbacks,
    onSelectIdle: deps.onSelectIdle,
    onSelectModeSketch: deps.onSelectModeSketch,
    onSelectModePart: deps.onSelectModePart,
    onSelectBottomTab: deps.onSelectBottomTab,
    onToggleOutliner: () => undefined,
  };
}

function useModeAndTabHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly modelUi: ReturnType<typeof useModelWorkspace>;
  readonly outliner: ReturnType<typeof useOutliner>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly lastEditedRef: ReturnType<typeof useLastEditedSketchTracker>;
}) {
  const { runtime, modelUi, outliner, step2, ui, lastEditedRef } = deps;

  const onSelectModePart = useCallback(() => {
    ui.pad.clearPad();
    step2.cancelEditDimension();
    step2.clearSelection();
    ui.setOpenMenu('none');
    activatePartMode(runtime);
    modelUi.setAppMode('model');
  }, [modelUi, runtime, step2, ui]);

  const onSelectModeSketch = useCallback(() => {
    ui.pad.clearPad();
    step2.cancelEditDimension();
    step2.clearSelection();
    modelUi.cancelExtrude();
    ui.setOpenMenu('none');
    const target = resolveSketchToReopen(runtime, outliner.selectedSketchId, lastEditedRef.current);
    if (target) {
      activateSketchView(runtime, target);
      modelUi.setAppMode('sketch');
    } else {
      ui.setOpenMenu('new-sketch');
    }
  }, [lastEditedRef, modelUi, outliner.selectedSketchId, runtime, step2, ui]);

  const onSelectIdle = useCallback(() => {
    modelUi.cancelExtrude();
    ui.handlers.requestLeaveOrSwitch(null);
  }, [modelUi, ui.handlers]);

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

function useControllerScreenProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly toast: ReturnType<typeof useToastNotifier>['toast'];
  readonly showToast: ReturnType<typeof useToastNotifier>['showToast'];
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly ui: ReturnType<typeof useUiOverlayWiring>;
  readonly modelUi: ReturnType<typeof useModelWorkspace>;
  readonly outliner: ReturnType<typeof useOutliner>;
  readonly files: ReturnType<typeof useProjectFiles>;
  readonly uiMode: 'sketch' | 'part';
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useModeAndTabHandlers>;
}) {
  const { runtime, rt, activeTool, step2, ui, modelUi, outliner, files, uiMode } = deps;
  const vm = buildSketchViewportModel({
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    gridSizeMm: rt.snapSettings.gridSizeMm,
    toolSnapshot: rt.toolSnapshot,
    idleNode: rt.idleNode,
    lastInputDevice: rt.lastInputDevice,
    constraintIconsVisible: step2.effectiveConstraintIconsVisible,
    selectedConstraintId: step2.effectiveSelectedConstraintId,
    editContext: step2.editContext,
    showSketchDimensions: step2.showSketchDimensions,
  });
  const visibleToolLabel =
    activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;
  const railCallbacks = buildRailAndMenuCallbacks({
    runtime,
    setOpenMenu: ui.setOpenMenu,
    pad: ui.pad,
    step2,
    handlers: ui.handlers,
  });
  const chrome = useRailAndViewChrome({
    runtime,
    rt,
    openMenu: ui.openMenu,
    setOpenMenu: ui.setOpenMenu,
    railCallbacks,
    showToast: deps.showToast,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    onButtonHint: ui.setButtonHint,
  });
  const assembled = assembleSketchScreenProps({
    runtime,
    rt,
    toast: deps.toast,
    activeTool,
    numericFieldKeys: deps.numericFieldKeys,
    step2,
    ui,
    vm,
    visibleToolLabel,
    leftTools: buildRailToolGroups(runtime.registry.list(), rt.toolSnapshot.activeToolId),
    railCallbacks,
    chrome,
    uiMode,
    bottomTabs: buildBottomTabItems(rt.doc, uiMode),
    showSketchDimensions: step2.showSketchDimensions,
    sizeScale: deps.deviceUi.sizeScale,
    snapStrengthPx: deps.deviceUi.snapStrengthPx,
    onChangeSizeScale: deps.deviceUi.setSizeScale,
    onChangeSnapStrengthPx: deps.deviceUi.setSnapStrengthPx,
    ...deps.modeHandlers,
  });
  return composeModelScreenProps(assembled, modelUi, ui.pad, ui.setOpenMenu, outliner, files);
}

/** Coordinates main UI v2 sketch/part shell, number pad, back-order navigation, and runtime actions. */
export function useSketchAppController(
  runtime: AppRuntime,
): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> & { readonly viewChrome: ReactNode } {
  const rt = useRuntimeSubscriptions(runtime);
  const { toast, showToast } = useToastNotifier();
  useIdleMergeToast(rt.idleNode.lastOutcome, showToast);
  const activeTool = runtime.toolManager.getActiveTool();
  const step2 = useStep2Controller({
    runtime,
    doc: rt.doc,
    activeToolId: rt.toolSnapshot.activeToolId,
    showToast,
  });
  const modelUi = useModelWorkspace(runtime, showToast);
  const outliner = useOutliner(runtime);
  const files = useProjectFiles(runtime, showToast);
  const deviceUi = useDeviceUiSettings(runtime);
  const numericFieldKeys =
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    [];
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
  const ui = useUiOverlayWiring(
    runtime,
    rt,
    activeTool,
    numericFieldKeys,
    step2,
    modelUi,
    showToast,
    () => {
      extrudeShortcutRef.current();
    },
  );
  extrudeShortcutRef.current = () => {
    if (modelUi.hasExtrudeProfile) {
      ui.pad.clearPad();
      ui.setOpenMenu('none');
      modelUi.onExtrudeTap();
    }
  };
  const lastEditedRef = useLastEditedSketchTracker(rt.doc.id, rt.doc.activeSketchId);
  const uiMode: 'sketch' | 'part' =
    rt.doc.activeSketchId !== null && !modelUi.extrudeOpen ? 'sketch' : 'part';
  const modeHandlers = useModeAndTabHandlers({
    runtime,
    modelUi,
    outliner,
    step2,
    ui,
    lastEditedRef,
  });
  return useControllerScreenProps({
    runtime,
    rt,
    toast,
    showToast,
    activeTool,
    numericFieldKeys,
    step2,
    ui,
    modelUi,
    outliner,
    files,
    uiMode,
    deviceUi,
    modeHandlers,
  });
}
