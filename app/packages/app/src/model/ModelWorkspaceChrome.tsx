import type { DisplayUnit, ExtrudeDirection } from '@3da/core';
import type {
  ExtrudeFilterOptionAvailability,
  ExtrudePickedChip,
  ExtrudeSelectionFilterKind,
  ExtrudeSketchOption,
  NumberPadKey,
} from '@3da/ui';
import type { ReactElement } from 'react';
import type { ExtrudeDraft } from '../../../features/extrude/src/index';
import { ALL_VISIBLE_SKETCHES_ID } from '../../../features/extrude/src/index';
import { LazyExtrudePanel } from '../panels/LazyPanels';

export type ModelWorkspaceChromeProps = {
  readonly sketchOptions?: readonly ExtrudeSketchOption[] | undefined;
  readonly onSelectSketch?: ((sketchId: string) => void) | undefined;
  readonly pickFilter?: ExtrudeSelectionFilterKind | undefined;
  readonly filterAvailability?:
    | Readonly<Partial<Record<ExtrudeSelectionFilterKind, ExtrudeFilterOptionAvailability>>>
    | undefined;
  readonly onPickFilter?: ((filter: ExtrudeSelectionFilterKind) => void) | undefined;
  readonly pickedSummary?: string | undefined;
  readonly pickedChips?: readonly ExtrudePickedChip[] | undefined;
  readonly onRemovePickedChip?: ((id: string) => void) | undefined;
  readonly targetBodyOptions?:
    readonly { readonly id: string; readonly label: string }[] | undefined;
  readonly selectedTargetBodyId?: string | undefined;
  readonly onSelectTargetBody?: ((bodyId: string) => void) | undefined;
  readonly openSketch?: boolean | undefined;
  readonly hasExistingBody: boolean;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision: number;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly draft: ExtrudeDraft | null;
  readonly editingName?: string | undefined;
  readonly headerSubtitle?: string | undefined;
  readonly regionMode?: 'all' | 'pick' | undefined;
  readonly profileLabel?: string | undefined;
  readonly onRegionMode?: ((mode: 'all' | 'pick') => void) | undefined;
  readonly canApply: boolean;
  readonly engineStatus?: 'idle' | 'loading' | 'ready' | 'error' | undefined;
  readonly engineError?: string | null | undefined;
  readonly onRetryEngine?: (() => void) | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'extrude-distance' | 'extrude-thickness') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onDirection: (value: ExtrudeDirection) => void;
  readonly onOperation: (value: 'add' | 'cut' | 'new' | 'intersect') => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

export function ModelWorkspaceChrome(props: ModelWorkspaceChromeProps): ReactElement {
  if (props.draft === null) {
    return <></>;
  }
  return (
    <LazyExtrudePanel
      sketchId={props.draft.allVisibleSketches ? ALL_VISIBLE_SKETCHES_ID : props.draft.sketchId}
      sketchOptions={props.sketchOptions}
      onSelectSketch={props.onSelectSketch}
      pickFilter={props.pickFilter}
      filterAvailability={props.filterAvailability}
      onPickFilter={props.onPickFilter}
      pickedSummary={props.pickedSummary}
      pickedChips={props.pickedChips}
      onRemovePickedChip={props.onRemovePickedChip}
      targetBodyOptions={props.targetBodyOptions}
      selectedTargetBodyId={props.selectedTargetBodyId}
      onSelectTargetBody={props.onSelectTargetBody}
      distanceMm={props.draft.distanceMm}
      direction={props.draft.direction}
      operation={props.draft.operation}
      hasExistingBody={props.hasExistingBody}
      openSketch={props.openSketch}
      thicknessMm={props.draft.thicknessMm ?? 0}
      displayUnit={props.displayUnit}
      displayPrecision={props.displayPrecision}
      editingFieldKey={props.editingFieldKey}
      editingBuffer={props.editingBuffer}
      canApply={props.canApply}
      engineStatus={props.engineStatus}
      engineError={props.engineError}
      onRetryEngine={props.onRetryEngine}
      editingName={props.editingName}
      headerSubtitle={props.headerSubtitle}
      regionMode={props.regionMode}
      profileLabel={props.profileLabel}
      onRegionMode={props.onRegionMode}
      showKeypadButton={props.showKeypadButton}
      padVisible={props.padVisible}
      onTogglePad={props.onTogglePad}
      onOpenField={props.onOpenField}
      onPadKey={props.onPadKey}
      onPadNext={props.onPadNext}
      onPadDone={props.onPadDone}
      onDirection={props.onDirection}
      onOperation={props.onOperation}
      onApply={props.onApply}
      onCancel={props.onCancel}
    />
  );
}
