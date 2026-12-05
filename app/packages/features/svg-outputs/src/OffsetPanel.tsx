import { useRef, type KeyboardEvent, type ReactElement } from 'react';
import { mmToDisplay, type DisplayUnit } from '@3da/core';
import {
  DialogActionButtons,
  DialogNumericRow,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
  type DialogSegmentedOption,
  type NumberPadKey,
} from '@3da/ui';
import type {
  OffsetCorners,
  OffsetLayerTarget,
  OffsetOriginalMode,
  OffsetSide,
} from './offsetTypes';
import './hatch.css';

export type OffsetPanelProps = {
  readonly subtitle: string;
  readonly distanceMm: number;
  readonly side: OffsetSide;
  readonly corners: OffsetCorners;
  readonly original: OffsetOriginalMode;
  readonly putOn: OffsetLayerTarget;
  readonly isEmpty: boolean;
  readonly exceededCap: boolean;
  readonly canApply: boolean;
  readonly disabledReason: string;
  readonly displayUnit: DisplayUnit;
  readonly displayPrecision?: number | undefined;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: 'offset-distance') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onSide: (side: OffsetSide) => void;
  readonly onCorners: (corners: OffsetCorners) => void;
  readonly onOriginal: (mode: OffsetOriginalMode) => void;
  readonly onPutOn: (target: OffsetLayerTarget) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const SIDE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'outside', label: 'Outside', testId: 'offset-side-outside' },
  { value: 'inside', label: 'Inside', testId: 'offset-side-inside' },
];

const CORNERS_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'round', label: 'Round', testId: 'offset-corners-round' },
  { value: 'sharp', label: 'Sharp', testId: 'offset-corners-sharp' },
];

const ORIGINAL_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'keep', label: 'Keep', testId: 'offset-original-keep' },
  { value: 'remove', label: 'Remove', testId: 'offset-original-remove' },
];

const LAYER_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'same', label: 'Same layer', testId: 'offset-layer-same' },
  { value: 'new', label: 'New layer', testId: 'offset-layer-new' },
];

function handleOffsetPanelKeyDown(
  e: KeyboardEvent<HTMLElement>,
  applyDisabled: boolean,
  onApply: () => void,
): void {
  if (e.key === 'Enter' && e.target instanceof HTMLButtonElement) {
    if (e.target.classList.contains('dlg-seg__opt')) {
      e.preventDefault();
      e.stopPropagation();
      const native = e.nativeEvent as { stopPropagation?: () => void } | undefined;
      native?.stopPropagation?.();
      if (!applyDisabled) onApply();
      return;
    }
  }
  handleDialogContainerKeyDown(e, applyDisabled, onApply);
}

function OffsetSegmentedRows(props: { readonly panelProps: OffsetPanelProps }): ReactElement {
  const { panelProps: p } = props;
  return (
    <>
      <DialogSegmentedRow
        label="Side"
        testId="offset-side-row"
        options={SIDE_OPTIONS}
        selectedValue={p.side}
        onSelect={(val) => {
          if (val === 'outside' || val === 'inside') p.onSide(val);
        }}
      />
      <DialogSegmentedRow
        label="Corners"
        testId="offset-corners-row"
        options={CORNERS_OPTIONS}
        selectedValue={p.corners}
        onSelect={(val) => {
          if (val === 'round' || val === 'sharp') p.onCorners(val);
        }}
      />
      <DialogSegmentedRow
        label="Original"
        testId="offset-original-row"
        options={ORIGINAL_OPTIONS}
        selectedValue={p.original}
        onSelect={(val) => {
          if (val === 'keep' || val === 'remove') p.onOriginal(val);
        }}
      />
      <DialogSegmentedRow
        label="Put on"
        testId="offset-layer-row"
        options={LAYER_OPTIONS}
        selectedValue={p.putOn}
        onSelect={(val) => {
          if (val === 'same' || val === 'new') p.onPutOn(val);
        }}
      />
    </>
  );
}

/** Floating Offset card matching frame svg-out-11-offset and the artwork panel style. */
export function OffsetPanel(props: OffsetPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const distanceBtnRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: distanceBtnRef,
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });

  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Offset"
      className="hatch-panel"
      data-testid="offset-panel"
      onKeyDown={(e) => {
        handleOffsetPanelKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="hatch-panel__hd">
        <h2 className="hatch-panel__title">Offset</h2>
        <span className="hatch-panel__sub" data-testid="offset-subtitle">
          {props.subtitle}
        </span>
      </div>
      <DialogNumericRow
        fieldKey="offset-distance"
        label="Distance"
        value={mmToDisplay(props.distanceMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.displayPrecision ?? 0.01}
        isEditing={props.editingFieldKey === 'offset-distance'}
        editingBuffer={props.editingBuffer}
        testId="offset-distance-field"
        inputTestId="offset-distance-input"
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={dialogRef}
        buttonRef={distanceBtnRef}
        applyDisabled={applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={() => {
          props.onOpenField('offset-distance');
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <OffsetSegmentedRows panelProps={props} />
      {props.exceededCap ? (
        <div className="hatch-panel__warn" role="alert" data-testid="offset-cap-warning">
          Exceeds 20,000 segments — pick fewer regions.
        </div>
      ) : props.isEmpty ? (
        <div className="hatch-panel__warn" role="status" data-testid="offset-empty-note">
          Nothing left
        </div>
      ) : null}
      <DialogActionButtons
        cancelTestId="offset-cancel"
        applyTestId="offset-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
