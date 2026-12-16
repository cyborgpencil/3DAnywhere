import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  collectComponentAnd2DSketchIds,
  is3DSketch,
  isFeatureEnabled,
  setActiveSketchCommand,
  type SketchBasePlaneChoice,
  type ModeId,
  type NodeId,
  type ProjectDocument,
  type Tool,
} from '@3da/core';
import { viewModeFromCamera } from '../../features/view-cube/src/index';
import { getActivePlaneFrame } from './sketchProjection';
import {
  useDiscreteCameraState,
  useLegacyOrImperativeCamera,
  type DiscreteCameraState,
} from './camera/useCameraSelectors';
import { setGridShown, setSnapEnabled, toggleSnapType, type SnapTypeKey } from '@3da/sketch';
import type {
  BackAction,
  BottomTabItem,
  OpenMenuKind,
  ToastMessage,
  useBackNavigation,
} from '@3da/ui';
import { defaultIsoCamera, type LookAtSolid } from '../../features/view-cube/src/index';
import { getImageEntriesSnapshot, subscribeImages } from './images/imageRegistry';
export { useUiOverlayState } from './sketchSubToolWorkspaces';
import { jumpCameraTo } from './cameraAnimation';
import type { AppRuntime } from './runtime';
import { applyFitAll, createSketchOnBasePlane } from './sketchViewCubeHandlers';
import { autoSendFinishedSketchTo2D } from './draw/drawLayersState';
import { ensure3DSketchOrbitCamera } from './sketch3d/create3DSketch';
import { registerLockedSketchToast } from './draw/drawLayersState';
import { buildActiveToolPanelProps } from './sketchViewModel';
import {
  buildBlockedMovePromptProps,
  buildLeaveToolPromptProps,
} from './sketchControllerPromptHelpers';
export { buildBlockedMovePromptProps, buildLeaveToolPromptProps };
import type { PendingLeave, useNumberPadControls } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';

export function useRuntimeSubscriptions(runtime: AppRuntime) {
  const doc = useSyncExternalStore(runtime.store.subscribe, runtime.store.getSnapshot);
  const imperative = isFeatureEnabled('imperativeCameraOverlays');
  const activeSketch = doc.activeSketchId !== null ? doc.nodes[doc.activeSketchId] : undefined;
  const activePlaneNormal =
    doc.activeSketchId !== null && !is3DSketch(activeSketch)
      ? getActivePlaneFrame(doc).normal
      : null;
  const camera = useLegacyOrImperativeCamera(runtime);
  const subscribedDiscrete = useDiscreteCameraState(runtime, imperative ? activePlaneNormal : null);
  const discreteCamera: DiscreteCameraState = imperative
    ? subscribedDiscrete
    : {
        projection: camera.projection,
        viewMode: activePlaneNormal ? viewModeFromCamera(camera, activePlaneNormal) : '3d-view',
      };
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
  const snapTempGrid = useSyncExternalStore(runtime.subscribeSnapTempGrid, runtime.getSnapTempGrid);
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
    discreteCamera,
    toolSnapshot,
    snapSettings,
    idleNode,
    viewport,
    lastInputDevice,
    lockedFace,
    snapTempGrid,
    sketchSelection,
    imageEntries,
    history,
  };
}

export function useToastNotifier() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const counterRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const clearToast = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);
  const showToast = useCallback((text: string, tone: 'success' | 'warn' = 'success') => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    counterRef.current += 1;
    const id = counterRef.current;
    setToast({ id, text, tone });
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);
  useEffect(
    () =>
      registerLockedSketchToast(() => {
        showToast('Layer is locked — unlock to edit', 'warn');
      }),
    [showToast],
  );
  return { toast, showToast, clearToast };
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
  uiMode: ModeId,
  sketchName: string,
): string {
  if (uiMode === 'sketch') {
    if (doc.activeSketchId === null) return 'Sketch';
    return sketchName.trim() || 'Sketch 1';
  }
  if (uiMode === 'cam') return 'CAM';
  if (uiMode === 'materials') return 'Materials';
  const comp = doc.nodes[doc.activeComponentId];
  return comp?.kind === 'component' ? formatPartTabLabel(comp.name) : 'Part 1';
}

export function buildBottomTabItems(
  doc: ProjectDocument,
  uiMode: ModeId,
): readonly BottomTabItem[] {
  const components = Object.values(doc.nodes).filter((node) => node.kind === 'component');
  const partTabs: BottomTabItem[] = components.map((comp) => ({
    id: comp.id,
    label: formatPartTabLabel(comp.name),
    kind: 'part',
    active: comp.id === doc.activeComponentId && (uiMode === 'part' || doc.activeSketchId === null),
  }));
  const componentAnd2DIds = collectComponentAnd2DSketchIds(doc);
  for (const id of componentAnd2DIds) {
    const sketch = doc.nodes[id];
    if (sketch?.kind !== 'sketch') continue;
    partTabs.push({
      id: sketch.id,
      label: sketch.name,
      kind: 'sketch',
      active: (uiMode === 'sketch' || uiMode === 'draw') && doc.activeSketchId === sketch.id,
    });
  }
  if (doc.activeSketchId !== null) {
    const activeSketch = doc.nodes[doc.activeSketchId];
    if (activeSketch?.kind === 'sketch' && !componentAnd2DIds.includes(activeSketch.id)) {
      partTabs.push({
        id: activeSketch.id,
        label: activeSketch.name,
        kind: 'sketch',
        active: uiMode === 'sketch' || uiMode === 'draw',
      });
    }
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
  readonly onAlign?: (() => void) | undefined;
  readonly alignActive?: boolean | undefined;
  readonly canAlign?: boolean | undefined;
  readonly alignTooltip?: string | undefined;
  readonly constructActive?: boolean | undefined;
  readonly onMove?: (() => void) | undefined;
  readonly moveActive?: boolean | undefined;
  readonly clearToast?: (() => void) | undefined;
};

function railAuxFields(deps: RailMenuDeps) {
  return {
    onMeasure: deps.onMeasure,
    onConstruct: deps.onConstruct,
    measureActive: deps.measureActive,
    measureTooltip: deps.measureTooltip,
    onAlign: deps.onAlign,
    alignActive: deps.alignActive,
    canAlign: deps.canAlign,
    alignTooltip: deps.alignTooltip,
    constructActive: deps.constructActive,
    onMove: deps.onMove,
    moveActive: deps.moveActive,
  };
}

export function buildRailAndMenuCallbacks(deps: RailMenuDeps) {
  const { runtime, setOpenMenu, pad, step2, handlers, solids, clearToast } = deps;
  const toggleMenu = (kind: OpenMenuKind) => (): void => {
    clearToast?.();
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
      pad.clearPad();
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
      clearToast?.();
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
    onCreateSketchOnPlane: (plane: SketchBasePlaneChoice) => {
      createSketchOnBasePlane(runtime, plane);
      setOpenMenu('none');
    },
  };
}

export function activatePartMode(runtime: AppRuntime): void {
  runtime.toolManager.deactivate({ force: 'discard' });
  runtime.sketchSelection.clear();
  runtime.idleNodeController.clearSelection();
  autoSendFinishedSketchTo2D(runtime, undefined, { transient: true });
  if (runtime.store.getDocument().activeSketchId !== null) {
    runtime.store.applyTransient(setActiveSketchCommand(null));
  }
  jumpCameraTo(runtime, defaultIsoCamera(runtime.store.getCamera()));
}

export function activateSketchView(runtime: AppRuntime, sketchId: NodeId): void {
  if (runtime.store.getDocument().activeSketchId !== sketchId) {
    runtime.store.applyTransient(setActiveSketchCommand(sketchId));
  }
  runtime.setLockedFace(null);
  if (is3DSketch(runtime.store.getDocument().nodes[sketchId])) {
    ensure3DSketchOrbitCamera(runtime);
  }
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
