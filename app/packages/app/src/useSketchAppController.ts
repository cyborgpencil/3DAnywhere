import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Tool } from '@3da/core';
import { setSnapEnabled, toggleSnapType, type SnapTypeKey } from '@3da/sketch';
import {
  getDefaultLayoutRegions,
  useBackNavigation,
  type BackAction,
  type OpenMenuKind,
  type PopupPosition,
  type SketchScreenProps,
  type ToastMessage,
} from '@3da/ui';
import type { AppRuntime } from './runtime';
import {
  buildActiveToolPanelProps,
  buildRailToolGroups,
  buildSketchViewportModel,
} from './sketchViewModel';
import {
  useNumberPadControls,
  useRuntimeActionHooks,
  type PendingLeave,
} from './useSketchNumberPad';

function useRuntimeSubscriptions(runtime: AppRuntime) {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getSnapshot);
  const camera = useSyncExternalStore(runtime.store.subscribeCamera, runtime.store.getCamera);
  const toolSnapshot = useSyncExternalStore(
    runtime.toolManager.subscribe,
    runtime.toolManager.getSnapshot,
  );
  const snapSettings = useSyncExternalStore(
    runtime.snapSettings.subscribe,
    runtime.snapSettings.getSettings,
  );
  const idleNode = useSyncExternalStore(
    runtime.idleNodeController.subscribe,
    runtime.idleNodeController.getSnapshot,
  );
  const viewport = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const lastInputDevice = useSyncExternalStore(
    runtime.subscribeInputDevice,
    runtime.getLastInputDevice,
  );
  const [history, setHistory] = useState(() => runtime.store.getHistorySnapshot());
  useEffect(() => {
    setHistory(runtime.store.getHistorySnapshot());
    return runtime.store.on('history', setHistory);
  }, [runtime]);
  return { doc, camera, toolSnapshot, snapSettings, idleNode, viewport, lastInputDevice, history };
}

function useToastNotifier() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const counterRef = useRef(0);
  const showToast = useCallback((text: string, tone: 'success' | 'warn' = 'success') => {
    counterRef.current += 1;
    const id = counterRef.current;
    setToast({ id, text, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);
  return { toast, showToast };
}

function buildLeaveToolPromptProps(
  runtime: AppRuntime,
  pendingLeave: PendingLeave,
  toolLabel: string,
  clearPending: () => void,
  resetPopup: () => void,
): SketchScreenProps['leaveToolPrompt'] {
  const finish = (force: 'apply' | 'discard') => {
    const next = pendingLeave;
    clearPending();
    if (next?.kind === 'activate') {
      runtime.toolManager.activate(next.toolId, { force });
    } else {
      runtime.toolManager.deactivate({ force });
    }
    resetPopup();
  };
  return {
    visible: pendingLeave !== null,
    toolLabel,
    onApplyAndLeave: () => {
      finish('apply');
    },
    onDiscardAndLeave: () => {
      finish('discard');
    },
    onKeepEditing: clearPending,
  };
}

function useStep1ToolHandlers(
  runtime: AppRuntime,
  pad: ReturnType<typeof useNumberPadControls>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  setOpenMenu: (m: OpenMenuKind) => void,
  setPopupCollapsed: (v: boolean) => void,
  setPopupPos: (pos: PopupPosition | null) => void,
  setPendingLeave: (p: PendingLeave) => void,
) {
  const requestLeaveOrSwitch = useCallback(
    (nextToolId: string | null) => {
      pad.clearPad();
      setOpenMenu('none');
      const currentToolId = runtime.toolManager.getActiveTool()?.id ?? null;
      const targetToolId = currentToolId === nextToolId ? null : nextToolId;
      if (targetToolId === null) {
        if (runtime.toolManager.deactivate().status === 'needs-apply-or-discard') {
          setPendingLeave({ kind: 'deactivate' });
          return;
        }
      } else {
        runtime.idleNodeController.clearSelection();
        if (runtime.toolManager.activate(targetToolId).status === 'needs-apply-or-discard') {
          setPendingLeave({ kind: 'activate', toolId: targetToolId });
          return;
        }
      }
      setPopupCollapsed(false);
      setPopupPos(null);
    },
    [pad, runtime, setOpenMenu, setPendingLeave, setPopupCollapsed, setPopupPos],
  );

  const handleApply = useCallback(() => {
    pad.flushPad();
    const snap = runtime.toolManager.getSnapshot();
    const label = snap.activeToolLabel ?? 'Tool';
    const isClosed = Boolean(snap.preview?.closedPolygonMm);
    if (runtime.toolManager.apply()) {
      setPopupCollapsed(false);
      showToast(
        isClosed
          ? `Applied · closed shape · ${label} stays on`
          : `Applied · ${label} stays on · tap ${label} again to leave`,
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

function buildRailAndMenuCallbacks(deps: {
  readonly runtime: AppRuntime;
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly handlers: ReturnType<typeof useStep1ToolHandlers>;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, openMenu, setOpenMenu, pad, handlers, showToast } = deps;
  return {
    onSelectTool: handlers.requestLeaveOrSwitch,
    onToggleModeMenu: () => {
      pad.clearPad();
      setOpenMenu((c) => (c === 'mode' ? 'none' : 'mode'));
    },
    onSelectModeSketch: () => {
      setOpenMenu('none');
    },
    onToggleSnapMenu: () => {
      pad.clearPad();
      setOpenMenu((c) => (c === 'snap' ? 'none' : 'snap'));
    },
    onToggleSnapMaster: () => {
      runtime.snapSettings.update((s) => setSnapEnabled(s, !s.enabled));
    },
    onToggleSnapType: (key: SnapTypeKey) => {
      runtime.snapSettings.update((s) => toggleSnapType(s, key));
    },
    onEditSnapGridSize: () => {
      pad.openField('snapGridSize');
    },
    onUndo: handlers.handleUndo,
    onRedo: handlers.handleRedo,
    onToggleMoreMenu: () => {
      pad.clearPad();
      setOpenMenu((c) => (c === 'more' ? 'none' : 'more'));
    },
    onExtrudeTap: () => {
      showToast('Extrude comes next (Step 4)', 'warn');
    },
    onOpenCanvasField: pad.openField,
    onTopRailTap: () => {
      if (openMenu !== 'none') {
        setOpenMenu('none');
      }
    },
  };
}

function buildPanelAndDialogProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly defaultRegions: ReturnType<typeof getDefaultLayoutRegions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly popupCollapsed: boolean;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly popupPos: PopupPosition | null;
  readonly setPopupPos: (pos: PopupPosition | null) => void;
  readonly pendingLeave: PendingLeave;
  readonly setPendingLeave: (p: PendingLeave) => void;
  readonly leaveAppPromptOpen: boolean;
  readonly setLeaveAppPromptOpen: (v: boolean) => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly handlers: ReturnType<typeof useStep1ToolHandlers>;
  readonly backNav: ReturnType<typeof useBackNavigation>;
}) {
  const { runtime, rt, defaultRegions, activeTool, pad, handlers } = deps;
  const activeToolPanel = buildActiveToolPanelProps({
    activeTool,
    toolSnapshot: rt.toolSnapshot,
    displayUnit: rt.doc.units.displayUnit,
    collapsed: deps.popupCollapsed,
    position: deps.popupPos,
    defaultPosition: { x: defaultRegions.popup.x, y: defaultRegions.popup.y },
    onApply: handlers.handleApply,
    onCancel: handlers.handleCancel,
    onCollapse: () => {
      pad.clearPad();
      deps.setPopupCollapsed(true);
    },
    onExpand: () => {
      deps.setPopupCollapsed(false);
    },
    onMove: deps.setPopupPos,
    onOpenField: pad.openField,
  });

  return {
    activeToolPanel: activeToolPanel
      ? {
          ...activeToolPanel,
          onSelectOption: (key: string, value: string) => {
            runtime.toolManager.setParam(key, value);
          },
        }
      : null,
    numberPad: {
      state: pad.padState,
      hasNextField:
        pad.padState !== null &&
        pad.padState.fieldKey !== 'snapGridSize' &&
        deps.numericFieldKeys.length > 1,
      onKey: pad.handlePadKey,
      onNext: pad.handlePadNext,
      onDone: pad.handlePadDone,
    },
    leaveToolPrompt: buildLeaveToolPromptProps(
      runtime,
      deps.pendingLeave,
      rt.toolSnapshot.activeToolLabel ?? 'Tool',
      () => {
        deps.setPendingLeave(null);
      },
      () => {
        deps.setPopupCollapsed(false);
        deps.setPopupPos(null);
      },
    ),
    leaveAppPrompt: {
      visible: deps.leaveAppPromptOpen,
      onStay: () => {
        deps.setLeaveAppPromptOpen(false);
        deps.backNav.cancelLeaveApp();
      },
      onConfirmLeave: deps.backNav.confirmLeaveApp,
    },
  };
}

function assembleSketchScreenProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly vm: ReturnType<typeof buildSketchViewportModel>;
  readonly railGroups: ReturnType<typeof buildRailToolGroups>;
  readonly defaultRegions: ReturnType<typeof getDefaultLayoutRegions>;
  readonly visibleToolLabel: string | null;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly openMenu: OpenMenuKind;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly popupCollapsed: boolean;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly popupPos: PopupPosition | null;
  readonly setPopupPos: (pos: PopupPosition | null) => void;
  readonly pendingLeave: PendingLeave;
  readonly setPendingLeave: (p: PendingLeave) => void;
  readonly leaveAppPromptOpen: boolean;
  readonly setLeaveAppPromptOpen: (v: boolean) => void;
  readonly toast: ToastMessage | null;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly handlers: ReturnType<typeof useStep1ToolHandlers>;
  readonly backNav: ReturnType<typeof useBackNavigation>;
}): Omit<
  SketchScreenProps,
  'canvasRef' | 'updatePrompt' | 'recoveryPrompt' | 'storageFullBanner' | 'extraChildren'
> {
  const { rt, vm, railGroups, visibleToolLabel } = deps;
  return {
    viewport: rt.viewport,
    projectName: rt.doc.name,
    sketchName: vm.sketchName,
    activeToolLabel: visibleToolLabel,
    viewLabel: rt.camera.projection === 'orthographic' ? 'Top · Ortho' : 'Top · Persp',
    inputStatusLabel: visibleToolLabel ? '1 finger draws (tool on)' : '1 finger selects node',
    hint: vm.hint,
    toast: deps.toast,
    openMenu: deps.openMenu,
    upperTools: railGroups.upper,
    lowerTools: railGroups.lower,
    canUndo: rt.history.sessionCanUndo || rt.history.canUndo,
    canRedo: rt.history.sessionCanRedo || rt.history.canRedo,
    hasClosedProfile: vm.hasClosedProfile,
    snapSettings: rt.snapSettings,
    scene: vm.scene,
    overlays: vm.overlays,
    ...buildPanelAndDialogProps(deps),
    ...buildRailAndMenuCallbacks(deps),
  };
}

function useIdleMergeToast(
  lastOutcome: ReturnType<AppRuntime['idleNodeController']['getSnapshot']>['lastOutcome'],
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): void {
  const lastOutcomeRef = useRef(lastOutcome);
  useEffect(() => {
    if (lastOutcome && lastOutcome !== lastOutcomeRef.current) {
      lastOutcomeRef.current = lastOutcome;
      if (lastOutcome.kind === 'merged') {
        showToast(lastOutcome.toast);
      }
    }
  }, [lastOutcome, showToast]);
}

function createBackActionExecutor(
  setLeaveAppPromptOpen: (v: boolean) => void,
  setPendingLeave: (p: PendingLeave) => void,
  clearPad: () => void,
  setOpenMenu: (m: OpenMenuKind) => void,
  requestLeaveOrSwitch: (id: string | null) => void,
) {
  return (action: BackAction): void => {
    if (action === 'close-leave-app-prompt') setLeaveAppPromptOpen(false);
    else if (action === 'close-leave-tool-prompt') setPendingLeave(null);
    else if (action === 'close-numpad') clearPad();
    else if (action === 'close-menu') setOpenMenu('none');
    else if (action === 'prompt-leave-tool') setPendingLeave({ kind: 'deactivate' });
    else if (action === 'leave-tool') requestLeaveOrSwitch(null);
    else if (action === 'prompt-leave-app') setLeaveAppPromptOpen(true);
  };
}

function useUiOverlayWiring(
  runtime: AppRuntime,
  rt: ReturnType<typeof useRuntimeSubscriptions>,
  activeTool: Tool | null,
  numericFieldKeys: readonly string[],
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const [openMenu, setOpenMenu] = useState<OpenMenuKind>('none');
  const [popupCollapsed, setPopupCollapsed] = useState(false);
  const [popupPos, setPopupPos] = useState<PopupPosition | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave>(null);
  const [leaveAppPromptOpen, setLeaveAppPromptOpen] = useState(false);
  const pad = useNumberPadControls(runtime, numericFieldKeys);
  const handlers = useStep1ToolHandlers(
    runtime,
    pad,
    showToast,
    setOpenMenu,
    setPopupCollapsed,
    setPopupPos,
    setPendingLeave,
  );
  const backNav = useBackNavigation({
    getState: () => ({
      leaveAppPromptOpen,
      leaveToolPromptOpen: pendingLeave !== null,
      numberPadOpen: pad.padState !== null,
      openMenu,
      activeToolId: rt.toolSnapshot.activeToolId,
      canLeave: rt.toolSnapshot.canLeave,
    }),
    onAction: createBackActionExecutor(
      setLeaveAppPromptOpen,
      setPendingLeave,
      pad.clearPad,
      setOpenMenu,
      handlers.requestLeaveOrSwitch,
    ),
  });
  useRuntimeActionHooks({
    runtime,
    activeTool,
    openMenu,
    popupCollapsed,
    leaveAppPromptOpen,
    pendingLeave,
    padOpen: pad.padState !== null,
    paramValues: rt.toolSnapshot.paramValues,
    preview: rt.toolSnapshot.preview,
    setOpenMenu,
    setPopupCollapsed,
    setLeaveAppPromptOpen,
    setPendingLeave,
    clearPad: pad.clearPad,
    ...handlers,
  });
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
    pad,
    handlers,
    backNav,
  };
}

/** Coordinates Step 1 sketch UI state, number pad, back-order navigation, and runtime actions. */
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
  const numericFieldKeys =
    activeTool?.params.filter((p) => p.kind !== 'boolean' && p.kind !== 'enum').map((p) => p.key) ??
    [];
  const ui = useUiOverlayWiring(runtime, rt, activeTool, numericFieldKeys, showToast);
  const vm = buildSketchViewportModel({
    doc: rt.doc,
    camera: rt.camera,
    viewport: rt.viewport,
    gridSizeMm: rt.snapSettings.gridSizeMm,
    toolSnapshot: rt.toolSnapshot,
    idleNode: rt.idleNode,
    lastInputDevice: rt.lastInputDevice,
  });
  const visibleToolLabel =
    activeTool && activeTool.rail.group !== 'hidden' ? rt.toolSnapshot.activeToolLabel : null;

  return assembleSketchScreenProps({
    runtime,
    rt,
    vm,
    railGroups: buildRailToolGroups(runtime.registry.list(), rt.toolSnapshot.activeToolId),
    defaultRegions: getDefaultLayoutRegions(rt.viewport),
    visibleToolLabel,
    activeTool,
    numericFieldKeys,
    toast,
    showToast,
    ...ui,
  });
}
