import { useEffect } from 'react';
import type { ToolEvent } from '@3da/core';
import type { GizmoMode } from '@3da/render';
import type { OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { OutlinerWorkspace } from '../outliner/useOutliner';
import type { PatternSession } from '../pattern/usePatternSession';
import type { AppRuntime } from '../runtime';
import type { useSketchAuxTools } from '../sketchAux';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { useMoveSession, type MoveSession } from './useMoveSession';

/**
 * Unified Transform entry point (`G`, Move, Rotate, Scale): with solids in Part / 3D view opens the
 * separated 3D Transform gizmo in the requested mode (or switches mode if already open); otherwise opens Move.
 */
export function routeMoveStart(
  modelUi: ModelWorkspace,
  move: MoveSession,
  requestedMode?: GizmoMode,
): void {
  if (modelUi.moveGizmo.open) {
    if (requestedMode && requestedMode !== modelUi.moveGizmo.mode) {
      modelUi.moveGizmo.setMode(requestedMode);
    } else {
      modelUi.moveGizmo.cancelMove();
    }
    return;
  }
  if (move.open) {
    move.cancel();
    return;
  }
  if (modelUi.moveGizmo.canMove) {
    modelUi.moveGizmo.openMove(requestedMode ?? 'move');
  } else if (move.partSolidHandles.length > 0) {
    modelUi.moveGizmo.openMoveWithHandles(move.partSolidHandles, requestedMode ?? 'move');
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

function gizmoHint(selectionName: string, mode: GizmoMode | undefined, detail: string): string {
  const modeLabel = mode === 'rotate' ? 'Rotate' : mode === 'scale' ? 'Scale' : 'Move';
  return selectionName === ''
    ? `${modeLabel} · ${detail}`
    : `${selectionName} · ${modeLabel} · ${detail}`;
}

/** Builds the Right Rail Move/Rotate/Scale UI state for the active model workspace. */
export function buildMoveUiProp(
  modelUi: ModelWorkspace,
  move: MoveSession,
  editingMovePad: boolean,
  pad: ReturnType<typeof useNumberPadControls>,
  setOpenMenu: (value: OpenMenuKind) => void,
  split: SplitSession,
  pattern?: PatternSession,
) {
  const triggerTransform = (requestedMode: GizmoMode) => {
    pad.clearPad();
    modelUi.booleanSession.cancelBoolean();
    split.cancelSplit();
    pattern?.cancelPattern();
    modelUi.hole.cancelDraft();
    modelUi.bridge.cancelDraft();
    modelUi.fillet.cancelDraft();
    modelUi.cancelRevolve();
    setOpenMenu('none');
    routeMoveStart(modelUi, move, requestedMode);
  };
  const label = move.selectionName !== '' ? move.selectionName : modelUi.moveGizmo.targetName;
  const activeMode = modelUi.moveGizmo.open ? modelUi.moveGizmo.mode : undefined;
  return {
    open: modelUi.moveGizmo.open || move.open,
    canMove: true,
    mode: activeMode,
    hint: move.open
      ? (move.hint ?? undefined)
      : modelUi.moveGizmo.editingFeatureName && !editingMovePad
        ? `Editing ${modelUi.moveGizmo.editingFeatureName} · delta, rotation & scale unlocked`
        : gizmoHint(
            label,
            activeMode,
            editingMovePad
              ? 'type a value · Tab next · Enter OK · Esc cancel'
              : modelUi.moveGizmo.moveHint,
          ),
    onMove: () => {
      triggerTransform('move');
    },
    onRotate: () => {
      triggerTransform('rotate');
    },
    canRotate: true,
    onScale: () => {
      triggerTransform('scale');
    },
    canScale: modelUi.solids.length > 0 || modelUi.moveGizmo.open,
  };
}
