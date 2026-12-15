import { useCallback } from 'react';
import {
  createSketchCommand,
  findBasePlaneId,
  isDrawNodeEffectivelyLocked,
  isFeatureEnabled,
  setActiveSketchCommand,
} from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import { MIRROR_TOOL_ID } from '../../features/sketch/src/mirror/manifest';
import { collectComponentAnd2DSketchIds } from './draw/drawSketchQuery';
import type { AppRuntime } from './runtime';
import { AUTO_PLANE_DRAW_TOOL_IDS } from './sketch-on-face/useAutoSketchPlane';
import type { SketchToolHandlers } from './sketchControllerHelpers';
import type { PendingLeave, useNumberPadControls } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';

/** OK / Apply commits the shape and then leaves the tool (2026-12-08, owner; was "stays on"). */
function formatApplyToast(label: string, isClosed: boolean, wasOver: boolean): string {
  if (wasOver) return `Reference · ${label}`;
  if (isClosed) return `Applied · closed · ${label}`;
  return `Applied · ${label}`;
}

function commitSketchToolApply(
  runtime: AppRuntime,
  pad: ReturnType<typeof useNumberPadControls>,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
  setPopupCollapsed: (v: boolean) => void,
  ensureDefaultPlane?: () => void,
): void {
  const preDoc = runtime.store.getDocument();
  if (
    isFeatureEnabled('drawMode') &&
    preDoc.activeSketchId !== null &&
    isDrawNodeEffectivelyLocked(preDoc, preDoc.activeSketchId)
  ) {
    showToast('Layer is locked — unlock to edit', 'warn');
    return;
  }
  pad.flushPad();
  const snap = runtime.toolManager.getSnapshot();
  if (snap.preview?.overConstraint) {
    showToast('Conflict · change value or Cancel', 'warn');
    return;
  }
  if (runtime.store.getDocument().activeSketchId === null) {
    ensureDefaultPlane?.();
  }
  if (!runtime.toolManager.apply()) return;
  setPopupCollapsed(false);
  runtime.toolManager.deactivate({ force: 'discard' });
  if (snap.activeToolId === MIRROR_TOOL_ID) {
    showToast('Applied · Mirror');
    return;
  }
  showToast(
    formatApplyToast(
      snap.activeToolLabel ?? 'Tool',
      Boolean(snap.preview?.closedPolygonMm),
      Boolean(snap.preview?.overConstraint),
    ),
  );
}

function ensureActiveSketchForSketchTool(runtime: AppRuntime, targetId: string | null): void {
  if (!targetId) return;
  if (AUTO_PLANE_DRAW_TOOL_IDS.has(targetId)) return;
  if (!targetId.startsWith('sketch.')) return;
  const doc = runtime.store.getDocument();
  if (doc.activeSketchId !== null) return;
  const existingId = [...collectComponentAnd2DSketchIds(doc)].reverse()[0];
  if (existingId) {
    runtime.store.applyTransient(setActiveSketchCommand(existingId));
    return;
  }
  const planeId = findBasePlaneId(doc, 'XY');
  if (planeId) {
    runtime.store.dispatch(createSketchCommand({ id: runtime.nextId(), planeId }));
  }
}

type SketchToolHandlersDeps = {
  readonly runtime: AppRuntime;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly cancelMove: () => boolean;
  readonly cancelHatch?: (() => boolean) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly clearToast?: (() => void) | undefined;
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly setPendingLeave: (p: PendingLeave) => void;
  readonly onUndoOverride?: (() => void) | undefined;
  readonly onRedoOverride?: (() => void) | undefined;
  readonly ensureDefaultPlaneForTypedApply?: (() => void) | undefined;
};

function runLeaveOrSwitch(deps: SketchToolHandlersDeps, nextToolId: string | null): void {
  const {
    runtime,
    pad,
    step2,
    cancelMove,
    cancelHatch,
    clearToast,
    setOpenMenu,
    setPopupCollapsed,
    setPendingLeave,
  } = deps;
  clearToast?.();
  pad.clearPad();
  cancelMove();
  cancelHatch?.();
  step2.cancelEditDimension();
  step2.clearSelection();
  runtime.idleNodeController.dismissPendingBlockedFix();
  setOpenMenu('none');
  setPopupCollapsed(false);
  const targetId = runtime.toolManager.getActiveTool()?.id === nextToolId ? null : nextToolId;
  if (targetId !== null) {
    runtime.idleNodeController.clearSelection();
    if (runtime.toolManager.getActiveTool() === null) {
      ensureActiveSketchForSketchTool(runtime, targetId);
    }
  }
  const res =
    targetId === null ? runtime.toolManager.deactivate() : runtime.toolManager.activate(targetId);
  if (res.status === 'needs-apply-or-discard') {
    setPendingLeave(
      targetId === null ? { kind: 'deactivate' } : { kind: 'activate', toolId: targetId },
    );
  }
}

export function useSketchToolHandlers(deps: SketchToolHandlersDeps): SketchToolHandlers {
  const { runtime, pad, showToast, setPopupCollapsed, onUndoOverride, onRedoOverride } = deps;

  const requestLeaveOrSwitch = useCallback(
    (nextToolId: string | null) => {
      runLeaveOrSwitch(deps, nextToolId);
    },
    [deps],
  );

  const handleApply = useCallback(() => {
    commitSketchToolApply(
      runtime,
      pad,
      showToast,
      setPopupCollapsed,
      deps.ensureDefaultPlaneForTypedApply,
    );
  }, [deps.ensureDefaultPlaneForTypedApply, pad, runtime, setPopupCollapsed, showToast]);

  const handleCancel = useCallback(() => {
    pad.clearPad();
    setPopupCollapsed(false);
    runtime.toolManager.cancel();
  }, [pad, runtime, setPopupCollapsed]);
  const handleUndo = useCallback(() => {
    pad.clearPad();
    if (onUndoOverride) onUndoOverride();
    else runtime.toolManager.stepBack();
  }, [onUndoOverride, pad, runtime]);
  const handleRedo = useCallback(() => {
    pad.clearPad();
    if (onRedoOverride) onRedoOverride();
    else runtime.toolManager.stepForward();
  }, [onRedoOverride, pad, runtime]);

  return { requestLeaveOrSwitch, handleApply, handleCancel, handleUndo, handleRedo };
}
