import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { setActiveComponentCommand, type NodeId, type Tool } from '@3da/core';
import {
  getDefaultLayoutRegions,
  useBackNavigation,
  type BottomTabItem,
  type OpenMenuKind,
  type PopupPosition,
  type RailToolItem,
  type SketchScreenProps,
} from '@3da/ui';
import { findSketchForExtrude } from '../../features/extrude/src/index';
import { formatViewLabel } from '../../features/view-cube/src/index';
import { useProjectFiles } from './files/useProjectFiles';
import { composeModelScreenProps } from './model/composeModelScreen';
import { useModelWorkspace } from './model/useModelWorkspace';
import { useOutliner } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  activatePartMode,
  activateSketchView,
  buildBottomTabItems,
  buildPanelAndDialogProps,
  buildRailAndMenuCallbacks,
  createBackActionExecutor,
  useIdleMergeToast,
  useRuntimeSubscriptions,
  useToastNotifier,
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
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly setPopupPos: (pos: PopupPosition | null) => void;
  readonly setPendingLeave: (p: PendingLeave) => void;
}): SketchToolHandlers {
  const { runtime, pad, step2, showToast, setOpenMenu, setPopupCollapsed, setPopupPos } = deps;
  const { setPendingLeave } = deps;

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
      setPopupCollapsed(false);
      setPopupPos(null);
    },
    [pad, runtime, setOpenMenu, setPendingLeave, setPopupCollapsed, setPopupPos, step2],
  );

  const handleApply = useCallback(() => {
    pad.flushPad();
    const snap = runtime.toolManager.getSnapshot();
    if (snap.preview?.overConstraint) {
      showToast('Conflict · change value or Cancel', 'warn');
      return;
    }
    if (runtime.toolManager.apply()) {
      setPopupCollapsed(false);
      showToast(
        formatApplyToast(
          snap.activeToolLabel ?? 'Tool',
          Boolean(snap.preview?.closedPolygonMm),
          Boolean(snap.preview?.overConstraint),
        ),
      );
    }
  }, [pad, runtime, setPopupCollapsed, showToast]);

  return {
    requestLeaveOrSwitch,
    handleApply,
    handleCancel: useCallback(() => {
      pad.clearPad();
      setPopupCollapsed(false);
      runtime.toolManager.cancel();
    }, [pad, runtime, setPopupCollapsed]),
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

function useUiOverlayState() {
  const [openMenu, setOpenMenu] = useState<OpenMenuKind>('none');
  const [popupCollapsed, setPopupCollapsed] = useState(false);
  const [popupPos, setPopupPos] = useState<PopupPosition | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave>(null);
  const [leaveAppPromptOpen, setLeaveAppPromptOpen] = useState(false);
  const [buttonHint, setButtonHint] = useState<string | null>(null);
  return {
    openMenu,
    setOpenMenu,
    popupCollapsed,
    setPopupCollapsed,
    popupPos,
    setPopupPos,
    pendingLeave,
    setPendingLeave,
    leaveAppPromptOpen,
    setLeaveAppPromptOpen,
    buttonHint,
    setButtonHint,
  };
}

function useUiOverlayWiring(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  numericFieldKeys: readonly string[],
  step2: ReturnType<typeof useStep2Controller>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  onExtrudeShortcut: () => void,
) {
  const uiState = useUiOverlayState();
  const customBridge = useMemo<CustomNumberPadBridge>(
    () => ({
      isActive: step2.isEditingDimension,
      getSpec: step2.getEditDimFieldSpec,
      applyValue: step2.updateEditDimFieldValue,
    }),
    [step2.getEditDimFieldSpec, step2.isEditingDimension, step2.updateEditDimFieldValue],
  );
  const pad = useNumberPadControls(runtime, numericFieldKeys, customBridge);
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
  useRuntimeActionHooks({
    runtime,
    activeTool,
    ...uiState,
    padOpen: pad.padState !== null,
    editingDimActive: step2.effectiveEditingDim !== null,
    hasSelectedConstraint: step2.effectiveSelectedConstraintId !== null,
    paramValues: rt.toolSnapshot.paramValues,
    preview: rt.toolSnapshot.preview,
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
    onExtrudeTap: onExtrudeShortcut,
    ...handlers,
  });
  return { ...uiState, pad, handlers, backNav };
}

function useLastEditedSketchTracker(docId: NodeId, activeSketchId: NodeId | null) {
  const ref = useRef<{ docId: NodeId; sketchId: NodeId | null }>({
    docId,
    sketchId: activeSketchId,
  });
  useEffect(() => {
    if (ref.current.docId !== docId) {
      ref.current = { docId, sketchId: activeSketchId };
    } else if (activeSketchId !== null) {
      ref.current.sketchId = activeSketchId;
    }
  }, [docId, activeSketchId]);
  return ref;
}

function resolveSketchToReopen(
  runtime: AppRuntime,
  selectedSketchId: NodeId | null,
  lastEdited: { readonly docId: NodeId; readonly sketchId: NodeId | null },
): NodeId | null {
  const doc = runtime.store.getDocument();
  if (doc.activeSketchId !== null) return doc.activeSketchId;
  if (selectedSketchId && doc.nodes[selectedSketchId]?.kind === 'sketch') return selectedSketchId;
  if (
    lastEdited.docId === doc.id &&
    lastEdited.sketchId &&
    doc.nodes[lastEdited.sketchId]?.kind === 'sketch'
  ) {
    return lastEdited.sketchId;
  }
  return findSketchForExtrude(doc, null);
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
  readonly defaultRegions: ReturnType<typeof getDefaultLayoutRegions>;
  readonly railCallbacks: ReturnType<typeof buildRailAndMenuCallbacks>;
  readonly chrome: ReturnType<typeof useRailAndViewChrome>;
  readonly uiMode: 'sketch' | 'part';
  readonly bottomTabs: readonly BottomTabItem[];
  readonly showSketchDimensions: boolean;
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
    showSketchDimensions: deps.showSketchDimensions,
    leftTools: deps.leftTools,
    bottomTabs: deps.bottomTabs,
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
      defaultRegions: deps.defaultRegions,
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
    defaultRegions: getDefaultLayoutRegions(rt.viewport),
    railCallbacks,
    chrome,
    uiMode,
    bottomTabs: buildBottomTabItems(rt.doc, uiMode),
    showSketchDimensions: step2.showSketchDimensions,
    ...deps.modeHandlers,
  });
  return composeModelScreenProps(assembled, modelUi, ui.setOpenMenu, outliner, files);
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
  const numericFieldKeys =
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    [];
  const extrudeShortcutRef = useRef<() => void>(() => undefined);
  const ui = useUiOverlayWiring(runtime, rt, activeTool, numericFieldKeys, step2, showToast, () => {
    extrudeShortcutRef.current();
  });
  extrudeShortcutRef.current = () => {
    if (modelUi.hasExtrudeProfile) {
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
    modeHandlers,
  });
}
