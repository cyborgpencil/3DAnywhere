import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  setActiveSketchCommand,
  type BasePlaneName,
  type NodeId,
  type ProjectDocument,
  type Tool,
} from '@3da/core';
import { setSnapEnabled, toggleSnapType, type SnapTypeKey } from '@3da/sketch';
import type {
  BackAction,
  BottomTabItem,
  OpenMenuKind,
  PopupPosition,
  SketchScreenProps,
  ToastMessage,
  getDefaultLayoutRegions,
  useBackNavigation,
} from '@3da/ui';
import { defaultIsoCamera, lookAtPlaneFrame } from '../../features/view-cube/src/index';
import { jumpCameraTo } from './cameraAnimation';
import type { AppRuntime } from './runtime';
import { getActivePlaneFrame } from './sketchProjection';
import { createSketchOnBasePlane } from './sketchViewCubeHandlers';
import { buildActiveToolPanelProps } from './sketchViewModel';
import type { PendingLeave, useNumberPadControls } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';

export function useRuntimeSubscriptions(runtime: AppRuntime) {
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

export function useToastNotifier() {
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

export function useIdleMergeToast(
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

export function createBackActionExecutor(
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

export function buildLeaveToolPromptProps(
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

export type SketchToolHandlers = {
  readonly requestLeaveOrSwitch: (nextToolId: string | null) => void;
  readonly handleApply: () => void;
  readonly handleCancel: () => void;
  readonly handleUndo: () => void;
  readonly handleRedo: () => void;
};

function formatPartTabLabel(name: string): string {
  const m = /^Component (\d+)$/.exec(name);
  return m?.[1] ? `Part ${m[1]}` : name;
}

export function buildBottomTabItems(
  doc: ProjectDocument,
  uiMode: 'sketch' | 'part',
): readonly BottomTabItem[] {
  const components = Object.values(doc.nodes).filter((node) => node.kind === 'component');
  const partTabs: BottomTabItem[] = components.map((comp) => ({
    id: comp.id,
    label: formatPartTabLabel(comp.name),
    kind: 'part',
    active: comp.id === doc.activeComponentId && (uiMode === 'part' || doc.activeSketchId === null),
  }));
  const activeSketch = doc.activeSketchId !== null ? doc.nodes[doc.activeSketchId] : undefined;
  if (activeSketch?.kind === 'sketch') {
    partTabs.push({
      id: activeSketch.id,
      label: activeSketch.name,
      kind: 'sketch',
      active: uiMode === 'sketch',
    });
  }
  return partTabs;
}

export function buildRailAndMenuCallbacks(deps: {
  readonly runtime: AppRuntime;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
}) {
  const { runtime, setOpenMenu, pad, step2, handlers } = deps;
  const toggleMenu = (kind: OpenMenuKind) => (): void => {
    pad.clearPad();
    setOpenMenu((c) => (c === kind ? 'none' : kind));
  };
  return {
    onSelectTool: handlers.requestLeaveOrSwitch,
    onToggleConstraintIcons: step2.onToggleConstraintIcons,
    onToggleShowSketchDimensions: step2.onToggleShowSketchDimensions,
    onToggleSnapMenu: toggleMenu('snap'),
    onToggleShowMenu: toggleMenu('show'),
    onToggleSettingsMenu: toggleMenu('settings'),
    onToggleFilesMenu: toggleMenu('files'),
    onToggleFeaturesPanel: toggleMenu('features'),
    onCloseFeaturesPanel: () => {
      setOpenMenu('none');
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
    onExtrudeTap: () => undefined,
    onOpenCanvasField: pad.openField,
    onTapDimensionValue: (dimId: NodeId) => {
      setOpenMenu('none');
      const spec = step2.startEditDimension(dimId);
      if (spec) pad.openFieldWithSpec(spec);
      else pad.clearPad();
    },
    onToggleDimensionLock: step2.onToggleDimensionLock,
    onTapConstraintIcon: step2.onTapConstraintIcon,
    onDeleteSelectedConstraint: () => {
      step2.onDeleteSelectedConstraint();
    },
    onSwapSelectedConstraint: () => {
      step2.onSwapSelectedConstraint();
    },
    onAddSketch: toggleMenu('new-sketch'),
    onCreateSketchOnPlane: (plane: BasePlaneName) => {
      createSketchOnBasePlane(runtime, plane);
      setOpenMenu('none');
    },
  };
}

export function activatePartMode(runtime: AppRuntime): void {
  runtime.toolManager.deactivate({ force: 'discard' });
  if (runtime.store.getDocument().activeSketchId !== null) {
    runtime.store.dispatch(setActiveSketchCommand(null));
  }
  jumpCameraTo(runtime, defaultIsoCamera(runtime.store.getCamera()));
}

export function activateSketchView(runtime: AppRuntime, sketchId: NodeId): void {
  if (runtime.store.getDocument().activeSketchId !== sketchId) {
    runtime.store.dispatch(setActiveSketchCommand(sketchId));
  }
  const nextDoc = runtime.store.getDocument();
  jumpCameraTo(runtime, lookAtPlaneFrame(runtime.store.getCamera(), getActivePlaneFrame(nextDoc)));
}

function buildResolvedActivePanel(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly defaultPos: PopupPosition;
  readonly activeTool: Tool | null;
  readonly popupCollapsed: boolean;
  readonly popupPos: PopupPosition | null;
  readonly setPopupPos: (pos: PopupPosition | null) => void;
  readonly collapse: () => void;
  readonly expand: () => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
}) {
  const { runtime, rt, defaultPos, activeTool, pad, step2, handlers } = deps;
  const editPanel = step2.buildEditPanel({
    collapsed: deps.popupCollapsed,
    position: deps.popupPos,
    defaultPosition: defaultPos,
    onApply: () => {
      pad.flushPad();
      step2.commitEditDimension();
    },
    onCancel: () => {
      pad.clearPad();
      step2.cancelEditDimension();
    },
    onCollapse: deps.collapse,
    onExpand: deps.expand,
    onMove: deps.setPopupPos,
    onOpenField: pad.openField,
  });
  const activeToolPanel =
    editPanel ??
    buildActiveToolPanelProps({
      activeTool,
      toolSnapshot: rt.toolSnapshot,
      units: rt.doc.units,
      collapsed: deps.popupCollapsed,
      position: deps.popupPos,
      defaultPosition: defaultPos,
      onApply: handlers.handleApply,
      onCancel: handlers.handleCancel,
      onCollapse: deps.collapse,
      onExpand: deps.expand,
      onMove: deps.setPopupPos,
      onOpenField: pad.openField,
      onSelectConstraintKind: (kind) => {
        runtime.toolManager.setParam('constraintKind', kind);
      },
    });
  return activeToolPanel
    ? {
        ...activeToolPanel,
        onSelectOption:
          activeToolPanel.onSelectOption ??
          ((key: string, value: string) => {
            runtime.toolManager.setParam(key, value);
          }),
      }
    : null;
}

export function buildPanelAndDialogProps(deps: {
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
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
  readonly backNav: ReturnType<typeof useBackNavigation>;
}) {
  const { runtime, rt, defaultRegions, pad, step2 } = deps;
  const activeToolPanel = buildResolvedActivePanel({
    ...deps,
    defaultPos: { x: defaultRegions.popup.x, y: defaultRegions.popup.y },
    collapse: () => {
      pad.clearPad();
      deps.setPopupCollapsed(true);
    },
    expand: () => {
      deps.setPopupCollapsed(false);
    },
  });
  return {
    activeToolPanel,
    numberPad: {
      state: pad.padState,
      hasNextField:
        pad.padState !== null &&
        pad.padState.fieldKey !== 'snapGridSize' &&
        step2.effectiveEditingDim === null &&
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
