import { createElement, type ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import { SketchMoveGizmo, type NumberPadKey } from '@3da/ui';
import { projectSketchToCanvas } from '../sketchProjection';
import type { BridgeFieldKey } from '../../../features/bridge-tool/src/types';
import type { MoveSession } from '../move/useMoveSession';
import type { BridgeSession } from './useBridgeSession';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { isBridgeFieldKey, isBridgePadInvalid } from './bridgeNumberPad';
import { buildBridgeHint } from './bridgeSupportHelpers';

export function renderSketchMoveGizmo(
  move: MoveSession,
  assembled?: {
    readonly viewMode: string;
    readonly viewport: { readonly width: number; readonly height: number };
  },
): ReactElement | null {
  const gizmo = move.sketchGizmo;
  if (!gizmo || !assembled) return null;
  const projectWithCamera = (pt: Vec2Mm, cam: typeof gizmo.camera): Point2D =>
    projectSketchToCanvas(pt, assembled.viewport, cam, gizmo.planeFrame);
  const toScreen =
    assembled.viewMode === 'sketch'
      ? undefined
      : (pt: Vec2Mm): Point2D => projectWithCamera(pt, gizmo.camera);
  return createElement(SketchMoveGizmo, {
    open: gizmo.open,
    visible: true,
    pivotMm: gizmo.planePivotMm,
    deltaMm: { x: move.draft?.x ?? 0, y: move.draft?.y ?? 0 },
    camera: gizmo.camera,
    viewport: assembled.viewport,
    ...(toScreen ? { toScreen } : {}),
    ...(gizmo.imperativeCamera
      ? {
          imperativeCamera: gizmo.imperativeCamera,
          projectWithCamera,
        }
      : {}),
    onDragDelta: ({ dx, dy }) => {
      move.updateDraft({ x: dx, y: dy });
    },
  });
}

export type BridgePadBindings = {
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: BridgeFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApplyWithPad: () => void;
  readonly onCancelWithPad: () => void;
};

/** Builds Bridge panel chrome, active number-pad flag, and hint string (`composeModelScreen`). */
export function buildBridgeChromeAndHint(
  bridge: BridgeSession,
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
): {
  readonly editingBridgePad: boolean;
  readonly bridgeChrome: ReactElement | null;
  readonly bridgeHint: string | null;
} {
  const editingBridgePad = pad.padState !== null && isBridgeFieldKey(pad.padState.fieldKey);
  const bridgeChrome = bridge.renderPanel({
    editingFieldKey: pad.padState?.fieldKey ?? null,
    editingBuffer: pad.padState?.buffer ?? '',
    padInvalid: isBridgePadInvalid(pad.padState),
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onOpenField: (key) => {
      pad.openField(key);
    },
    onApplyWithPad: () => {
      pad.flushPad();
      bridge.applyDraft();
    },
    onCancelWithPad: () => {
      pad.clearPad();
      bridge.cancelDraft();
    },
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
  });
  const bridgeHint = bridge.open
    ? buildBridgeHint(bridge.draft, {
        bridgeSupportEnabled: bridge.bridgeSupportEnabled,
        sameBodyDetected: bridge.sameBodyDetected,
        supportHitStatus: bridge.supportHitStatus,
      })
    : null;
  return { editingBridgePad, bridgeChrome, bridgeHint };
}
