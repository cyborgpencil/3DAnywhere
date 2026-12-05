import { useCallback } from 'react';
import type { OpenMenuKind } from '@3da/ui';
import type { AppRuntime } from './runtime';
import type { SketchToolHandlers } from './sketchControllerHelpers';
import type { PendingLeave, useNumberPadControls } from './useSketchNumberPad';
import type { useStep2Controller } from './useStep2Controller';

function formatApplyToast(label: string, isClosed: boolean, wasOver: boolean): string {
  if (wasOver) return `Reference · ${label} stays on`;
  if (isClosed) return `Applied · closed · ${label} stays on`;
  return `Applied · ${label} stays on`;
}

export function useSketchToolHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly pad: ReturnType<typeof useNumberPadControls>;
  readonly step2: ReturnType<typeof useStep2Controller>;
  readonly cancelMove: () => boolean;
  readonly cancelHatch?: (() => boolean) | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  readonly setOpenMenu: (m: OpenMenuKind) => void;
  readonly setPopupCollapsed: (v: boolean) => void;
  readonly setPendingLeave: (p: PendingLeave) => void;
}): SketchToolHandlers {
  const {
    runtime,
    pad,
    step2,
    cancelMove,
    cancelHatch,
    showToast,
    setOpenMenu,
    setPopupCollapsed,
    setPendingLeave,
  } = deps;

  const requestLeaveOrSwitch = useCallback(
    (nextToolId: string | null) => {
      pad.clearPad();
      cancelMove();
      cancelHatch?.();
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
    [cancelHatch, cancelMove, pad, runtime, setOpenMenu, setPendingLeave, setPopupCollapsed, step2],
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

  const handleCancel = useCallback(() => {
    pad.clearPad();
    setPopupCollapsed(false);
    runtime.toolManager.cancel();
  }, [pad, runtime, setPopupCollapsed]);
  const handleUndo = useCallback(() => {
    pad.clearPad();
    runtime.toolManager.stepBack();
  }, [pad, runtime]);
  const handleRedo = useCallback(() => {
    pad.clearPad();
    runtime.toolManager.stepForward();
  }, [pad, runtime]);

  return { requestLeaveOrSwitch, handleApply, handleCancel, handleUndo, handleRedo };
}
