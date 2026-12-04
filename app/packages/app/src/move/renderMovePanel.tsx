import type { ReactElement } from 'react';
import { mmToDisplay, type UnitSettings } from '@3da/core';
import { parseNumberPadValue, type NumberPadState } from '@3da/ui';
import { LazyMovePanel } from '../panels/LazyPanels';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { isMoveAxisKey, type MoveDraft } from './useMoveDraft';

export type MovePanelData = {
  readonly draft: MoveDraft;
  readonly inSketch: boolean;
  readonly targetName: string;
  readonly canApply: boolean;
  readonly units: UnitSettings;
};

type PadControls = ReturnType<typeof useNumberPadControls>;

function isInvalid(padState: NumberPadState | null): boolean {
  return (
    padState !== null &&
    isMoveAxisKey(padState.fieldKey) &&
    parseNumberPadValue(padState.buffer, padState.min, padState.max) === null
  );
}

/** The Move card wired to the shared NumberPad controls (keyboard on desktop, pad on touch). */
export function renderMovePanel(
  data: MovePanelData,
  pad: PadControls,
  showKeypadButton: boolean | undefined,
  handlers: { readonly apply: () => void; readonly cancel: () => void },
): ReactElement {
  const { draft, units } = data;
  const padState = pad.padState;
  const editing = padState !== null && isMoveAxisKey(padState.fieldKey);
  return (
    <LazyMovePanel
      x={mmToDisplay(draft.x, units.displayUnit)}
      y={mmToDisplay(draft.y, units.displayUnit)}
      z={mmToDisplay(draft.z, units.displayUnit)}
      zEnabled={!data.inSketch}
      displayUnit={units.displayUnit}
      displayPrecision={units.precision}
      targetName={data.targetName}
      editingFieldKey={editing ? padState.fieldKey : null}
      editingBuffer={editing ? padState.buffer : ''}
      canApply={data.canApply && !isInvalid(padState)}
      showKeypadButton={showKeypadButton}
      padVisible={pad.padVisible}
      onTogglePad={pad.togglePadVisible}
      onOpenField={(key) => {
        pad.openField(key);
      }}
      onPadKey={pad.handlePadKey}
      onPadNext={pad.handlePadNext}
      onPadDone={pad.handlePadDone}
      onApply={() => {
        pad.flushPad();
        handlers.apply();
      }}
      onCancel={() => {
        pad.clearPad();
        handlers.cancel();
      }}
    />
  );
}
