import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Tool } from '@3da/core';
import { useBackNavigation, type OpenMenuKind, type SketchScreenProps } from '@3da/ui';
import { useDeviceUiSettings } from './deviceUiSettings';
import { useFileWorkspace } from './files/useFileWorkspace';
import type { ProjectFilesWorkspace } from './files/useProjectFiles';
import { composeModelScreenProps } from './model/composeModelScreen';
import { createExtrudeNumberPadBridge, isExtrudePadInvalid } from './model/extrudeNumberPad';
import { useModelWorkspace, type ModelWorkspace } from './model/useModelWorkspace';
import { COMMAND_CATALOG } from './commandCatalog';
import { useModeAndTabHandlers } from './modeTabHandlers';
import { useSketchAuxTools } from './sketchAux';
import { useOutliner, type OutlinerWorkspace } from './outliner/useOutliner';
import type { AppRuntime } from './runtime';
import {
  buildBlockedMovePromptProps,
  buildBottomTabItems,
  buildRailAndMenuCallbacks,
  createBackActionExecutor,
  useIdleMergeToast,
  useLastEditedSketchTracker,
  useRuntimeSubscriptions,
  useToastNotifier,
  useUiOverlayState,
  type SketchToolHandlers,
} from './sketchControllerHelpers';
import { assembleSketchScreenProps } from './sketchScreenAssembler';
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
  readonly setPendingLeave: (p: PendingLeave) => void;
}): SketchToolHandlers {
  const { runtime, pad, step2, showToast, setOpenMenu, setPopupCollapsed, setPendingLeave } = deps;

  const requestLeaveOrSwitch = useCallback(
    (nextToolId: string | null) => {
      pad.clearPad();
      step2.cancelEditDimension();
      step2.clearSelection();
      runtime.idleNodeController.dismissPendingBlockedFix();
      setOpenMenu('none');
      setPopupCollapsed(false);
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
    [pad, runtime, setOpenMenu, setPendingLeave, setPopupCollapsed, step2],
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
  const dialogScopeKey = modelUi.extrudeOpen
    ? 'extrude'
    : step2.effectiveEditingDim
      ? `dim:${step2.effectiveEditingDim.dimId}`
      : uiState.openMenu === 'snap'
        ? 'snap'
        : (rt.toolSnapshot.activeToolId ?? 'none');
  const pad = useNumberPadControls(
    runtime,
    numericFieldKeys,
    [dimBridge, extrudeBridge],
    dialogScopeKey,
  );
  const handlers = useSketchToolHandlers({ runtime, pad, step2, showToast, ...uiState });
  const blockedPromptOpen = Boolean(
    buildBlockedMovePromptProps(rt.doc, rt.toolSnapshot.activeToolId, rt.idleNode, runtime),
  );
  const backNav = useBackNavigation({
    getState: () => ({
      leaveAppPromptOpen: uiState.leaveAppPromptOpen,
      leaveToolPromptOpen: uiState.pendingLeave !== null,
      blockedMovePromptOpen: blockedPromptOpen,
      numberPadOpen: pad.padState !== null,
      openMenu: uiState.openMenu,
      activeToolId: rt.toolSnapshot.activeToolId,
      canLeave: rt.toolSnapshot.canLeave,
    }),
    onAction: createBackActionExecutor(
      uiState.setLeaveAppPromptOpen,
      uiState.setPendingLeave,
      runtime.idleNodeController.dismissPendingBlockedFix,
      pad.clearPad,
      uiState.setOpenMenu,
      handlers.requestLeaveOrSwitch,
    ),
  });
  return { pad, handlers, backNav, blockedPromptOpen };
}

function blockedMoveFixHandlers(runtime: AppRuntime) {
  return {
    applyBlockedMoveFix: () => {
      runtime.idleNodeController.applyPendingBlockedFix();
    },
    dismissBlockedMoveFix: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
    },
  };
}

function overlayActionArgs(input: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly modelUi: ModelWorkspace;
  readonly outliner: OutlinerWorkspace;
  readonly onExportProject: (() => void) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly onExtrudeShortcut: () => void;
  readonly uiState: ReturnType<typeof useUiOverlayState>;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
  readonly blockedPromptOpen: boolean;
  readonly aux: ReturnType<typeof useSketchAuxTools>;
}) {
  const { runtime, rt, activeTool, modelUi, outliner, uiState, pad, step2, handlers, aux } = input;
  const extrudePadInvalid = isExtrudePadInvalid(pad.padState);
  return {
    runtime,
    activeTool,
    hasActiveSketch: rt.doc.activeSketchId !== null,
    canExtrude: modelUi.hasExtrudeProfile,
    canUndo: rt.history.sessionCanUndo || rt.history.canUndo,
    canRedo: rt.history.sessionCanRedo || rt.history.canRedo,
    outlinerOpen: outliner.open,
    ...uiState,
    blockedMovePromptOpen: input.blockedPromptOpen,
    padOpen: pad.padState !== null,
    padVisible: pad.padVisible,
    isDesktopInput: rt.lastInputDevice === 'mouse',
    editingDimActive: step2.effectiveEditingDim !== null,
    extrudeOpen: modelUi.extrudeOpen,
    canApplyExtrude: modelUi.canApplyExtrude && !extrudePadInvalid,
    hasSelectedConstraint: step2.effectiveSelectedConstraintId !== null,
    paramValues: rt.toolSnapshot.paramValues,
    preview: rt.toolSnapshot.preview,
    ...blockedMoveFixHandlers(runtime),
    clearPad: pad.clearPad,
    cancelPad: pad.cancelPad,
    hidePadOnly: pad.hidePadOnly,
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
    onCloseOutliner: outliner.close,
    onExportProject: input.onExportProject,
    onExtrudeTap: input.onExtrudeShortcut,
    solids: modelUi.solids,
    showToast: input.showToast,
    onOpenCommandSearch: () => {
      uiState.setOpenMenu('command-search');
    },
    onMeasure: aux.startMeasure,
    onAuxTap: aux.onTap,
    onCancelAux: aux.cancel,
    ...handlers,
  };
}

function viewportModelFor(
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  step2: ReturnType<typeof useStep2Controller>,
  ui: { readonly aux: { readonly hint: string | null } },
) {
  return buildSketchViewportModel({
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
    measureHint: ui.aux.hint,
  });
}

function commandSearchFor(
  ui: {
    readonly setOpenMenu: (menu: OpenMenuKind) => void;
    readonly aux: { readonly runCommand: (id: string) => void };
  },
  desktop: boolean,
) {
  return {
    commands: desktop
      ? COMMAND_CATALOG
      : COMMAND_CATALOG.filter((command) => !command.id.startsWith('svg.')),
    onRun: (id: string) => {
      ui.setOpenMenu('none');
      ui.aux.runCommand(id);
    },
    onClose: () => {
      ui.setOpenMenu('none');
    },
  };
}

function useUiOverlayWiring(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  numericFieldKeys: readonly string[],
  step2: ReturnType<typeof useStep2Controller>,
  modelUi: ModelWorkspace,
  outliner: OutlinerWorkspace,
  onExportProject: (() => void) | undefined,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  onExtrudeShortcut: () => void,
) {
  const uiState = useUiOverlayState();
  const { setPopupCollapsed } = uiState;
  useEffect(() => {
    if (!rt.toolSnapshot.activeToolId) {
      setPopupCollapsed(false);
    }
  }, [rt.toolSnapshot.activeToolId, setPopupCollapsed]);
  const { pad, handlers, backNav, blockedPromptOpen } = useUiBridgesAndBackNav({
    runtime,
    rt,
    activeTool,
    numericFieldKeys,
    step2,
    modelUi,
    showToast,
    uiState,
  });
  const aux = useSketchAuxTools(runtime);
  useRuntimeActionHooks(
    overlayActionArgs({
      runtime,
      rt,
      activeTool,
      modelUi,
      outliner,
      onExportProject,
      showToast,
      onExtrudeShortcut,
      uiState,
      pad,
      step2,
      handlers,
      blockedPromptOpen,
      aux,
    }),
  );
  return { ...uiState, pad, handlers, backNav, aux };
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
  readonly files: ProjectFilesWorkspace;
  readonly uiMode: 'sketch' | 'part';
  readonly deviceUi: ReturnType<typeof useDeviceUiSettings>;
  readonly modeHandlers: ReturnType<typeof useModeAndTabHandlers>;
}) {
  const { runtime, rt, activeTool, step2, ui, modelUi, outliner, files, uiMode } = deps;
  const vm = viewportModelFor(rt, step2, ui);
  const visibleToolLabel =
    activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;
  const railCallbacks = buildRailAndMenuCallbacks({
    runtime,
    setOpenMenu: ui.setOpenMenu,
    pad: ui.pad,
    step2,
    handlers: ui.handlers,
    solids: modelUi.solids,
    onMeasure: ui.aux.startMeasure,
    onConstruct: ui.aux.startConstruct,
    measureActive: ui.aux.measureArmed,
    constructActive: ui.aux.constructArmed,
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
    outlinerSelectedNodeId: outliner.selectedNodeId,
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
  return composeModelScreenProps(
    { ...assembled, commandSearch: commandSearchFor(ui, rt.viewport.width >= 1000) },
    modelUi,
    ui.pad,
    ui.setOpenMenu,
    outliner,
    files,
  );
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
  const uiMode: 'sketch' | 'part' =
    rt.doc.activeSketchId !== null && !modelUi.extrudeOpen ? 'sketch' : 'part';
  const files = useFileWorkspace(runtime, showToast, outliner.selectedNodeId, uiMode);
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
    outliner,
    files.fileMenu.onExportProject,
    showToast,
    () => {
      extrudeShortcutRef.current();
    },
  );
  extrudeShortcutRef.current = () => {
    if (modelUi.hasExtrudeProfile) {
      runtime.idleNodeController.dismissPendingBlockedFix();
      ui.pad.clearPad();
      ui.setOpenMenu('none');
      modelUi.onExtrudeTap();
    }
  };
  const lastEditedRef = useLastEditedSketchTracker(rt.doc.id, rt.doc.activeSketchId);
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
