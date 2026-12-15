import type { ReactElement } from 'react';
import { mmToDisplay, type UnitSettings, type Vec3 } from '@3da/core';
import { parseNumberPadValue, type NumberPadState } from '@3da/ui';
import { LazyMovePanel } from '../panels/LazyPanels';
import type { useNumberPadControls } from '../useSketchNumberPad';
import { draftRotationDeg, isMoveAxisKey, type MoveDraft } from './useMoveDraft';

export type MovePanelData = {
  readonly draft: MoveDraft;
  readonly zEnabled: boolean;
  readonly rotationEnabled?: boolean | undefined;
  readonly planeUnlock?: { readonly unlocked: boolean; readonly onToggle: () => void } | undefined;
  readonly targetName: string;
  readonly editingName?: string | undefined;
  readonly canApply: boolean;
  readonly blockedReason?: string | null | undefined;
  readonly onUnlockBlockers?: (() => void) | undefined;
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
  const rotationDeg: Vec3 | undefined = data.rotationEnabled ? draftRotationDeg(draft) : undefined;
  return (
    <LazyMovePanel
      x={mmToDisplay(draft.x, units.displayUnit)}
      y={mmToDisplay(draft.y, units.displayUnit)}
      z={mmToDisplay(draft.z, units.displayUnit)}
      zEnabled={data.zEnabled}
      rotationDeg={rotationDeg}
      rotationEnabled={data.rotationEnabled}
      planeUnlock={data.planeUnlock}
      displayUnit={units.displayUnit}
      displayPrecision={units.precision}
      targetName={data.targetName}
      editingName={data.editingName}
      editingFieldKey={editing ? padState.fieldKey : null}
      editingBuffer={editing ? padState.buffer : ''}
      canApply={data.canApply && !isInvalid(padState)}
      blockedReason={data.blockedReason}
      onUnlockBlockers={data.onUnlockBlockers}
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
