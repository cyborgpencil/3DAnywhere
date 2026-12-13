import { formatLength } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import { isHoleFieldKey, isHolePadInvalid } from './holeNumberPad';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { MoveSession } from '../move/useMoveSession';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';

export function buildHoleChromeAndHint(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
) {
  const editingHolePad = pad.padState !== null && isHoleFieldKey(pad.padState.fieldKey);
  const holeChrome = modelUi.renderHolePanel({
    editingFieldKey: pad.padState?.fieldKey ?? null,
    editingBuffer: pad.padState?.buffer ?? '',
    padInvalid: isHolePadInvalid(pad.padState),
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onOpenField: (key) => {
      pad.openField(key);
    },
    onApplyWithPad: () => {
      pad.flushPad();
      modelUi.hole.applyDraft();
    },
    onCancelWithPad: () => {
      pad.clearPad();
      modelUi.hole.cancelDraft();
    },
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
  });
  const holeDraft = modelUi.hole.draft;
  const holeHint = modelUi.holeOpen
    ? holeDraft?.referencePicking
      ? `Hole · pick edge, hole center, vertex, face or body for ${holeDraft.referencePickSlot === 2 ? '2nd ' : ''}Ref (Esc exits pick)`
      : holeDraft?.reference
        ? `Hole · Ref ${holeDraft.reference.label} (${formatLength(holeDraft.referenceOffsetMm ?? 12, modelUi.displayUnit, { precision: modelUi.displayPrecision })})`
        : (holeDraft?.pointsMm.length ?? 0) === 0
          ? 'Hole · hover & click any face to place'
          : 'Hole · drag to move, click more points, or press Enter'
    : null;
  return { editingHolePad, holeChrome, holeHint };
}

export function buildHoleTapActions(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return {
    holeOpen: modelUi.holeOpen,
    canHole: modelUi.canHole,
    onHoleTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      modelUi.booleanSession.cancelBoolean();
      setOpenMenu('none');
      modelUi.onHoleTap();
    },
  };
}
