import type { OpenMenuKind } from '@3da/ui';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { MoveSession } from '../move/useMoveSession';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { isRevolvePadInvalid, REVOLVE_ANGLE2_KEY, REVOLVE_ANGLE_KEY } from './revolveNumberPad';

export function isEditingRevolvePad(fieldKey: string | null | undefined): boolean {
  return fieldKey === REVOLVE_ANGLE_KEY || fieldKey === REVOLVE_ANGLE2_KEY;
}

export function revolveHasSecondField(draft: ModelWorkspace['revolveDraft']): boolean {
  return draft?.angleMode === 'two-sides';
}

export function buildRevolveChrome(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
) {
  const padState = pad.padState;
  return modelUi.renderRevolveChrome({
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    padInvalid: isRevolvePadInvalid(padState),
    onOpenField: (key) => {
      pad.openField(key);
    },
    onApplyWithPad: () => {
      pad.flushPad();
      modelUi.applyRevolve();
    },
    onCancelWithPad: () => {
      pad.clearPad();
      modelUi.cancelRevolve();
    },
  });
}

export function buildRevolveTapActions(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  return {
    onRevolveTap: () => {
      pad.clearPad();
      move.cancel();
      split.cancelSplit();
      setOpenMenu('none');
      modelUi.onRevolveTap();
    },
  };
}
