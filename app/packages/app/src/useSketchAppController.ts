import { useCallback, useMemo, useState } from 'react';
import type { NodeId, Tool } from '@3da/core';
import {
  getDefaultLayoutRegions,
  useBackNavigation,
  type OpenMenuKind,
  type PopupPosition,
  type SketchScreenProps,
} from '@3da/ui';
import type { AppRuntime } from './runtime';
import {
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
import { useStep2Controller } from './useStep2Controller';

function formatApplyToast(label: string, isClosed: boolean, wasOver: boolean): string {
  if (wasOver) return `Added as reference · ${label} stays on`;
  if (isClosed) return `Applied · closed shape · ${label} stays on`;
  return `Applied · ${label} stays on · tap ${label} again to leave`;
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

  const handleSwapOverConstraint = useCallback(
    (conflictDimId: NodeId) => {
      pad.flushPad();
      runtime.toolManager.setParam('swapOverConstraint', conflictDimId);
      if (runtime.toolManager.apply()) {
        setPopupCollapsed(false);
        showToast('Swapped driving dimension · old size unlocked');
      }
    },
    [pad, runtime, setPopupCollapsed, showToast],
  );

  return {
    requestLeaveOrSwitch,
    handleApply,
    handleSwapOverConstraint,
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
  };
}

function useUiOverlayWiring(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  numericFieldKeys: readonly string[],
  step2: ReturnType<typeof useStep2Controller>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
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
    ...handlers,
  });
  return { ...uiState, pad, handlers, backNav };
}

/** Coordinates Step 1 & Step 2 sketch UI state, number pad, back-order navigation, and runtime actions. */
export function useSketchAppController(
  runtime: AppRuntime,
): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> {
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
  const numericFieldKeys =
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    [];
  const ui = useUiOverlayWiring(runtime, rt, activeTool, numericFieldKeys, step2, showToast);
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
  });
  const visibleToolLabel =
    activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;
  const railGroups = buildRailToolGroups(runtime.registry.list(), rt.toolSnapshot.activeToolId);
  const defaultRegions = getDefaultLayoutRegions(rt.viewport);

  return {
    viewport: rt.viewport,
    projectName: rt.doc.name,
    sketchName: vm.sketchName,
    activeToolLabel: visibleToolLabel,
    viewLabel: rt.camera.projection === 'orthographic' ? 'Top · Ortho' : 'Top · Persp',
    inputStatusLabel: visibleToolLabel ? '1 finger draws (tool on)' : '1 finger selects node',
    hint: vm.hint,
    toast,
    openMenu: ui.openMenu,
    constraintIconsVisible: step2.effectiveConstraintIconsVisible,
    constraintIconsForcedOn: step2.constraintIconsForcedOn,
    upperTools: railGroups.upper,
    lowerTools: railGroups.lower,
    canUndo: rt.history.sessionCanUndo || rt.history.canUndo,
    canRedo: rt.history.sessionCanRedo || rt.history.canRedo,
    hasClosedProfile: vm.hasClosedProfile,
    snapSettings: rt.snapSettings,
    scene: vm.scene,
    overlays: vm.overlays,
    ...buildPanelAndDialogProps({
      runtime,
      rt,
      defaultRegions,
      activeTool,
      numericFieldKeys,
      step2,
      ...ui,
    }),
    ...buildRailAndMenuCallbacks({
      runtime,
      openMenu: ui.openMenu,
      setOpenMenu: ui.setOpenMenu,
      pad: ui.pad,
      step2,
      handlers: ui.handlers,
      showToast,
    }),
  };
}
