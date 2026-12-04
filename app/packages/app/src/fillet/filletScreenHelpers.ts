import type { OpenMenuKind } from '@3da/ui';
import { isFilletPadInvalid } from './filletNumberPad';
import type { ModelWorkspace } from '../model/useModelWorkspace';
import type { MoveSession } from '../move/useMoveSession';
import type { SplitSession } from '../split/useSplitSession';
import type { useNumberPadControls } from '../useSketchNumberPad';

export function buildFilletChrome(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  showToggleButton: boolean,
) {
  const padState = pad.padState;
  return modelUi.renderFilletPanel({
    editingFieldKey: padState?.fieldKey ?? null,
    editingBuffer: padState?.buffer ?? '',
    showKeypadButton: showToggleButton,
    padVisible: pad.padVisible,
    onTogglePad: pad.togglePadVisible,
    onPadKey: pad.handlePadKey,
    onPadNext: pad.handlePadNext,
    onPadDone: pad.handlePadDone,
    padInvalid: isFilletPadInvalid(padState),
    onOpenField: (key) => {
      pad.openField(key);
    },
    onApplyWithPad: () => {
      pad.flushPad();
      modelUi.fillet.applyDraft();
    },
    onCancelWithPad: () => {
      pad.clearPad();
      modelUi.fillet.cancelDraft();
    },
  });
}

export function computeFilletPillHint(
  draft: ModelWorkspace['fillet']['draft'],
): string | undefined {
  if (!draft) return undefined;
  if (draft.edges.length === 0) return 'pick edges on the solid';
  const noun = draft.edges.length === 1 ? 'edge' : 'edges';
  return `${String(draft.edges.length)} ${noun} · type a size`;
}

export function chamferHasSecondField(draft: ModelWorkspace['fillet']['draft']): boolean {
  return draft?.mode === 'chamfer' && draft.chamferType !== 'equal';
}

export function buildFilletTapActions(
  modelUi: ModelWorkspace,
  pad: ReturnType<typeof useNumberPadControls>,
  move: MoveSession,
  split: SplitSession,
  setOpenMenu: (value: OpenMenuKind) => void,
) {
  const clearTransient = () => {
    pad.clearPad();
    move.cancel();
    split.cancelSplit();
    setOpenMenu('none');
  };
  return {
    onFilletTap: () => {
      clearTransient();
      modelUi.onFilletTap();
    },
    onChamferTap: () => {
      clearTransient();
      modelUi.onChamferTap();
    },
  };
}
