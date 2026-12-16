import type { DisplayUnit } from '@3da/core';
import type { NumberPadKey } from '@3da/ui';
import type { ReactElement } from 'react';
import type { HoleFieldKey, HoleThreadDraft } from '../../../features/hole/src/index';
import { LazyHolePanel } from './LazyHolePanel';
import type { HoleSession } from './useHoleSession';

export function HolePanelChrome(props: {
  readonly hole: HoleSession;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly canApply: boolean;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: HoleFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  if (!props.hole.open || !props.hole.draft) {
    return <></>;
  }
  return (
    <LazyHolePanel
      draft={props.hole.draft}
      displayUnit={props.displayUnit}
      displayPrecision={props.displayPrecision}
      editingFieldKey={props.editingFieldKey}
      editingBuffer={props.editingBuffer}
      selectedPointIndex={props.hole.selectedPointIndex}
      canApply={props.canApply}
      disabledReason={props.hole.disabledReason}
      contextLabel={props.hole.contextLabel}
      featureLabel={props.hole.featureLabel}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      onTogglePad={props.onTogglePad}
      onOpenField={props.onOpenField}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
      onTypeChange={(holeType) => {
        props.hole.updateDraft({ holeType });
      }}
      onThreadChange={(nextThread: HoleThreadDraft) => {
        props.hole.updateDraft({ thread: nextThread });
      }}
      onDepthModeChange={(depthMode) => {
        props.hole.updateDraft({ depthMode });
      }}
      onSelectPoint={props.hole.setSelectedPointIndex}
      onRemovePoint={props.hole.removePoint}
      onTogglePickReference={props.hole.toggleReferencePicking}
      onClearReference={props.hole.clearReference}
      onFlipReference={props.hole.flipReference}
      onTogglePickReference2={props.hole.toggleReference2Picking}
      onClearReference2={props.hole.clearReference2}
      onFlipReference2={props.hole.flipReference2}
      onApply={props.onApply}
      onCancel={props.onCancel}
    />
  );
}
