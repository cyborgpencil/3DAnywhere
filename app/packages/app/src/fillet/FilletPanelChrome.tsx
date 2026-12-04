import type { DisplayUnit } from '@3da/core';
import type { NumberPadKey } from '@3da/ui';
import type { ReactElement } from 'react';
import type { FilletFieldKey } from '../../../features/fillet/src/types';
import { LazyFilletPanel } from './filletLoader';
import type { FilletSession } from './useFilletSession';

export function FilletPanelChrome(props: {
  readonly fillet: FilletSession;
  readonly featureName: string;
  readonly contextLabel: string;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly padInvalid: boolean;
  readonly previewError: string | null;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: FilletFieldKey) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  if (!props.fillet.draft) {
    return <></>;
  }
  const canApply = props.fillet.canApply && !props.padInvalid;
  return (
    <LazyFilletPanel
      draft={props.fillet.draft}
      featureName={props.featureName}
      contextLabel={props.contextLabel}
      tangentAddedCount={props.fillet.tangentAddedCount}
      displayUnit={props.displayUnit}
      displayPrecision={props.displayPrecision}
      editingFieldKey={props.editingFieldKey}
      editingBuffer={props.editingBuffer}
      canApply={canApply}
      disabledReason={props.padInvalid ? 'OK: enter a valid size' : props.fillet.disabledReason}
      previewError={props.previewError}
      unpickableReason={props.fillet.unpickableReason}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      onTogglePad={props.onTogglePad}
      onOpenField={props.onOpenField}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
      onUpdateDraft={props.fillet.updateDraft}
      onApply={props.onApply}
      onCancel={props.onCancel}
    />
  );
}
