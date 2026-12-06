import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  setActiveSketchCommand,
  type BasePlaneName,
  type NodeId,
  type ProjectDocument,
  type Tool,
} from '@3da/core';
import { setGridShown, setSnapEnabled, toggleSnapType, type SnapTypeKey } from '@3da/sketch';
import type {
  BackAction,
  BottomTabItem,
  ContextMenuAnchor,
  OpenMenuKind,
  SketchScreenProps,
  ToastMessage,
  useBackNavigation,
} from '@3da/ui';
import { defaultIsoCamera, type LookAtSolid } from '../../features/view-cube/src/index';
import { describeBlockedMove, type IdleNodeSnapshot } from '../../features/close-gap/src/index';
import { findSketchForExtrude } from '../../features/extrude/src/index';
import { getImageEntriesSnapshot, subscribeImages } from './images/imageRegistry';
import { jumpCameraTo } from './cameraAnimation';
import type { AppRuntime } from './runtime';
import { getActiveSketchFromDoc } from './sketchOverlayBuilders';
import { getActivePlaneFrame } from './sketchProjection';
import { applyFitAll, createSketchOnBasePlane, lookAtSketchFrame } from './sketchViewCubeHandlers';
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
  const lockedFace = useSyncExternalStore(runtime.subscribeLockedFace, runtime.getLockedFace);
  const sketchSelection = useSyncExternalStore(
    runtime.sketchSelection.subscribe,
    runtime.sketchSelection.getSnapshot,
  );
  const imageEntries = useSyncExternalStore(subscribeImages, getImageEntriesSnapshot);
  const [history, setHistory] = useState(() => runtime.store.getHistorySnapshot());
  useEffect(() => {
    setHistory(runtime.store.getHistorySnapshot());
    return runtime.store.on('history', setHistory);
  }, [runtime]);
  return {
    doc,
    camera,
    toolSnapshot,
    snapSettings,
    idleNode,
    viewport,
    lastInputDevice,
    lockedFace,
    sketchSelection,
    imageEntries,
    history,
  };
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
      if (lastOutcome.kind === 'merged' || lastOutcome.toast.startsWith('Applied fix')) {
        showToast(lastOutcome.toast);
      }
    }
  }, [lastOutcome, showToast]);
}

export function createBackActionExecutor(
  setLeaveAppPromptOpen: (v: boolean) => void,
  setPendingLeave: (p: PendingLeave) => void,
  dismissBlockedMoveFix: () => void,
  clearPad: () => void,
  setOpenMenu: (m: OpenMenuKind) => void,
  requestLeaveOrSwitch: (id: string | null) => void,
) {
  return (action: BackAction): void => {
    if (action === 'close-leave-app-prompt') setLeaveAppPromptOpen(false);
    else if (action === 'close-leave-tool-prompt') setPendingLeave(null);
    else if (action === 'close-blocked-move-prompt') dismissBlockedMoveFix();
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
): SketchScreenProps['leaveToolPrompt'] {
  const finish = (force: 'apply' | 'discard') => {
    const next = pendingLeave;
    clearPending();
    if (next?.kind === 'activate') {
      runtime.toolManager.activate(next.toolId, { force });
    } else {
      runtime.toolManager.deactivate({ force });
    }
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

export function resolveActiveContextName(
  doc: ProjectDocument,
  uiMode: 'sketch' | 'part',
  sketchName: string,
): string {
  if (uiMode === 'sketch') {
    return sketchName.trim() || 'Sketch 1';
  }
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? formatPartTabLabel(comp.name) : 'Part 1';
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

type RailMenuDeps = {
  readonly runtime: AppRuntime;
  readonly setOpenMenu: (fn: OpenMenuKind | ((c: OpenMenuKind) => OpenMenuKind)) => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
  readonly solids?: readonly LookAtSolid[] | undefined;
  readonly onMeasure?: (() => void) | undefined;
  readonly onConstruct?: (() => void) | undefined;
  readonly measureActive?: boolean | undefined;
  readonly measureTooltip?: string | undefined;
  readonly constructActive?: boolean | undefined;
  readonly onMove?: (() => void) | undefined;
  readonly moveActive?: boolean | undefined;
};

function railAuxFields(deps: RailMenuDeps) {
  return {
    onMeasure: deps.onMeasure,
    onConstruct: deps.onConstruct,
    measureActive: deps.measureActive,
    measureTooltip: deps.measureTooltip,
    constructActive: deps.constructActive,
    onMove: deps.onMove,
    moveActive: deps.moveActive,
  };
}

export function buildRailAndMenuCallbacks(deps: RailMenuDeps) {
  const { runtime, setOpenMenu, pad, step2, handlers, solids } = deps;
  const toggleMenu = (kind: OpenMenuKind) => (): void => {
    runtime.idleNodeController.dismissPendingBlockedFix();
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
    ...railAuxFields(deps),
    onToggleFilesMenu: toggleMenu('files'),
    onToggleFeaturesPanel: toggleMenu('features'),
    onCloseFeaturesPanel: () => {
      setOpenMenu('none');
    },
    onToggleSnapMaster: () => {
      runtime.snapSettings.update((s) => setSnapEnabled(s, !s.enabled));
    },
    onToggleSnapType: (key: SnapTypeKey) => {
      runtime.snapSettings.update((s) => {
        const next = toggleSnapType(s, key);
        return key === 'grid' ? setGridShown(next, next.types.grid) : next;
      });
    },
    onEditSnapGridSize: () => {
      pad.openField('snapGridSize');
    },
    onUndo: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      handlers.handleUndo();
    },
    onRedo: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      handlers.handleRedo();
    },
    onExtrudeTap: () => undefined,
    onOpenCanvasField: pad.openField,
    onTapDimensionValue: (dimId: NodeId) => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      setOpenMenu('none');
      const spec = step2.startEditDimension(dimId);
      if (spec) pad.openFieldWithSpec(spec);
      else pad.clearPad();
    },
    onToggleDimensionLock: (dimId: NodeId) => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      step2.onToggleDimensionLock(dimId);
    },
    onTapConstraintIcon: (constraintId: NodeId) => {
      runtime.idleNodeController.dismissPendingBlockedFix();
      step2.onTapConstraintIcon(constraintId);
    },
    onDeleteSelectedConstraint: () => {
      step2.onDeleteSelectedConstraint();
    },
    onSwapSelectedConstraint: () => {
      step2.onSwapSelectedConstraint();
    },
    onAddSketch: toggleMenu('new-sketch'),
    onFitAll: () => {
      applyFitAll(runtime, solids);
    },
    onCloseContextMenu: () => {
      setOpenMenu('none');
    },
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
  runtime.setLockedFace(null);
  const nextDoc = runtime.store.getDocument();
  jumpCameraTo(
    runtime,
    lookAtSketchFrame(runtime.store.getCamera(), nextDoc, getActivePlaneFrame(nextDoc)),
  );
}

function buildResolvedActivePanel(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
}) {
  const { runtime, rt, activeTool, pad, step2, handlers } = deps;
  const editPanel = step2.buildEditPanel({
    onApply: () => {
      pad.flushPad();
      step2.commitEditDimension();
    },
    onCancel: () => {
      pad.clearPad();
      step2.cancelEditDimension();
    },
    onOpenField: pad.openField,
  });
  const activeToolPanel =
    editPanel ??
    buildActiveToolPanelProps({
      activeTool,
      toolSnapshot: rt.toolSnapshot,
      units: rt.doc.units,
      onApply: handlers.handleApply,
      onCancel: handlers.handleCancel,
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

export function buildBlockedMovePromptProps(
  doc: ProjectDocument,
  activeToolId: string | null,
  idleNode: IdleNodeSnapshot,
  runtime: AppRuntime,
  showShortcutBadges = false,
): SketchScreenProps['blockedMovePrompt'] {
  const pending = idleNode.pendingBlockedFix;
  if (!pending || activeToolId !== null || doc.activeSketchId !== pending.sketchId) {
    return undefined;
  }
  const sketch = getActiveSketchFromDoc(doc);
  const desc = describeBlockedMove(sketch, pending.blockerIds, doc.units);
  if (!desc.primaryBlockerId) {
    return undefined;
  }
  return {
    visible: true,
    promptPrefix: desc.promptPrefix,
    promptHighlight: desc.promptHighlight,
    promptSuffix: desc.promptSuffix,
    showShortcutBadges,
    onApplyFix: () => {
      runtime.idleNodeController.applyPendingBlockedFix();
    },
    onNotNow: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
    },
  };
}

export function buildPanelAndDialogProps(deps: {
  readonly runtime: AppRuntime;
  readonly rt: ReturnType<typeof useRuntimeSubscriptions>;
  readonly activeTool: Tool | null;
  readonly numericFieldKeys: readonly string[];
  readonly pendingLeave: PendingLeave;
  readonly setPendingLeave: (p: PendingLeave) => void;
  readonly leaveAppPromptOpen: boolean;
  readonly setLeaveAppPromptOpen: (v: boolean) => void;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly handlers: SketchToolHandlers;
  readonly backNav: ReturnType<typeof useBackNavigation>;
}) {
  const { runtime, rt, pad, step2 } = deps;
  const activeToolPanel = buildResolvedActivePanel(deps);
  const blockedMovePrompt = buildBlockedMovePromptProps(
    rt.doc,
    rt.toolSnapshot.activeToolId,
    rt.idleNode,
    runtime,
    rt.lastInputDevice === 'mouse',
  );
  return {
    activeToolPanel,
    blockedMovePrompt,
    numberPad: {
      state: pad.padState,
      visible: pad.padVisible,
      showToggleButton: rt.lastInputDevice === 'mouse',
      hasNextField:
        pad.padState !== null &&
        pad.padState.fieldKey !== 'snapGridSize' &&
        step2.effectiveEditingDim === null &&
        deps.numericFieldKeys.length > 1,
      onKey: pad.handlePadKey,
      onNext: pad.handlePadNext,
      onDone: pad.handlePadDone,
      onToggleVisible: pad.togglePadVisible,
    },
    leaveToolPrompt: buildLeaveToolPromptProps(
      runtime,
      deps.pendingLeave,
      rt.toolSnapshot.activeToolLabel ?? 'Tool',
      () => {
        deps.setPendingLeave(null);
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

export function useUiOverlayState() {
  const [openMenu, setOpenMenu] = useState<OpenMenuKind>('none');
  const [popupCollapsed, setPopupCollapsed] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState<ContextMenuAnchor | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave>(null);
  const [leaveAppPromptOpen, setLeaveAppPromptOpen] = useState(false);
  const [buttonHint, setButtonHint] = useState<string | null>(null);
  const [contextTarget, setContextTarget] = useState<'canvas' | 'selection'>('canvas');
  return {
    openMenu,
    setOpenMenu,
    popupCollapsed,
    setPopupCollapsed,
    contextMenuPos,
    setContextMenuPos,
    pendingLeave,
    setPendingLeave,
    leaveAppPromptOpen,
    setLeaveAppPromptOpen,
    buttonHint,
    setButtonHint,
    contextTarget,
    setContextTarget,
  };
}

export function useLastEditedSketchTracker(docId: NodeId, activeSketchId: NodeId | null) {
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

export function resolveSketchToReopen(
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
