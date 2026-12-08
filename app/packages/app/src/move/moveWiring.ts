import { useEffect } from 'react';
import type { ToolEvent } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { AppRuntime } from '../runtime';
import type { useSketchAuxTools } from '../sketchAux';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { useMoveSession, type MoveSession } from './useMoveSession';

/**
 * One Move entry point: with solids selected in Part / 3D view (no active sketch) `G` / rail Move
 * opens the 3D gizmo; anything else opens the Move card. Both commit through `applyMoveDelta`.
 */
export function routeMoveStart(modelUi: ModelWorkspace, move: MoveSession): void {
  if (modelUi.moveGizmo.open) {
    modelUi.moveGizmo.cancelMove();
    return;
  }
  if (move.open) {
    move.cancel();
    return;
  }
  if (modelUi.moveGizmo.canMove) {
    modelUi.moveGizmo.toggleMove();
  } else if (move.partSolidHandles.length > 0) {
    modelUi.moveGizmo.openMoveWithHandles(move.partSolidHandles);
  } else {
    move.start();
  }
}

/** Builds the Move tool from the model workspace (solids, Features row) and the Outliner row. */
export function useMoveFor(
  runtime: AppRuntime,
  modelUi: ModelWorkspace,
  outliner: OutlinerWorkspace,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
): MoveSession {
  return useMoveSession({
    runtime,
    solids: modelUi.solids,
    selectedSolids: modelUi.selectedSolids,
    outlinerNodeId: outliner.selectedNodeId,
    timelineFeatureId: modelUi.timeline.selectedFeatureId,
    showToast,
  });
}

/** Opening Move closes any open side menu (it shares the top-left slot) and the number pad. */
export function useMoveChromeSync(
  open: boolean,
  setOpenMenu: (menu: OpenMenuKind) => void,
  clearPad: () => void,
): void {
  useEffect(() => {
    if (!open) return;
    setOpenMenu('none');
    clearPad();
  }, [open, setOpenMenu, clearPad]);
}

/** Keyboard, Enter / Esc and sketch-pick hooks for the Move tool in the runtime action handler. */
export function moveActionFields(
  move: MoveSession,
  pad: ReturnType<typeof useNumberPadControls>,
  aux: ReturnType<typeof useSketchAuxTools>,
) {
  return {
    moveOpen: move.open,
    onMove: move.start,
    applyMove: () => {
      pad.flushPad();
      move.apply();
    },
    cancelMove: () => {
      pad.clearPad();
      move.cancel();
    },
    onAuxTap: (event: ToolEvent) => aux.onTap(event) || move.onTap(event),
    onCancelAux: aux.cancel,
  };
}
