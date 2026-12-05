import { useRef, type ReactElement, type RefObject } from 'react';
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
import type { HatchLayerTarget, HatchOutlineMode } from './hatchTypes';
import './hatch.css';

export type HatchPanelProps = {
  readonly subtitle: string;
  readonly spacingMm: number;
  readonly angleDeg: number;
  readonly crossHatch: boolean;
  readonly outline: HatchOutlineMode;
  readonly putOn: HatchLayerTarget;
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
  readonly onOpenField: (key: 'hatch-spacing' | 'hatch-angle') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onCrossHatch: (enabled: boolean) => void;
  readonly onOutline: (mode: HatchOutlineMode) => void;
  readonly onPutOn: (target: HatchLayerTarget) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const CROSS_HATCH_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'off', label: 'Off', testId: 'hatch-cross-off' },
  { value: 'on', label: 'On', testId: 'hatch-cross-on' },
];

const OUTLINE_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'keep', label: 'Keep', testId: 'hatch-outline-keep' },
  { value: 'remove', label: 'Remove', testId: 'hatch-outline-remove' },
];

const LAYER_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'same', label: 'Same layer', testId: 'hatch-layer-same' },
  { value: 'new', label: 'New layer', testId: 'hatch-layer-new' },
];

function HatchNumericRows(props: {
  readonly panelProps: HatchPanelProps;
  readonly dialogRef: RefObject<HTMLElement | null>;
  readonly spacingBtnRef: RefObject<HTMLButtonElement | null>;
}): ReactElement {
  const { panelProps: p, dialogRef, spacingBtnRef } = props;
  const applyDisabled = !p.canApply;
  return (
    <>
      <DialogNumericRow
        fieldKey="hatch-spacing"
        label="Spacing"
        value={mmToDisplay(p.spacingMm, p.displayUnit)}
        unit={p.displayUnit}
        precision={p.displayPrecision ?? 0.01}
        isEditing={p.editingFieldKey === 'hatch-spacing'}
        editingBuffer={p.editingBuffer}
        testId="hatch-spacing-field"
        inputTestId="hatch-spacing-input"
        showKeypadButton={p.showKeypadButton}
        padVisible={p.padVisible}
        dialogRef={dialogRef}
        buttonRef={spacingBtnRef}
        applyDisabled={applyDisabled}
        onApply={p.onApply}
        onTogglePad={p.onTogglePad}
        onOpenField={() => {
          p.onOpenField('hatch-spacing');
        }}
        onPadKey={p.onPadKey}
        onPadNext={p.onPadNext}
        onPadDone={p.onPadDone}
      />
      <DialogNumericRow
        fieldKey="hatch-angle"
        label="Angle"
        value={p.angleDeg}
        unit="°"
        precision={0.01}
        formatRaw={Number.isInteger(p.angleDeg)}
        isEditing={p.editingFieldKey === 'hatch-angle'}
        editingBuffer={p.editingBuffer}
        testId="hatch-angle-field"
        inputTestId="hatch-angle-input"
        showKeypadButton={p.showKeypadButton}
        padVisible={p.padVisible}
        dialogRef={dialogRef}
        applyDisabled={applyDisabled}
        onApply={p.onApply}
        onTogglePad={p.onTogglePad}
        onOpenField={() => {
          p.onOpenField('hatch-angle');
        }}
        onPadKey={p.onPadKey}
        onPadNext={p.onPadNext}
        onPadDone={p.onPadDone}
      />
    </>
  );
}

function HatchSegmentedRows(props: { readonly panelProps: HatchPanelProps }): ReactElement {
  const { panelProps: p } = props;
  return (
    <>
      <DialogSegmentedRow
        label="Cross-hatch"
        testId="hatch-cross-row"
        options={CROSS_HATCH_OPTIONS}
        selectedValue={p.crossHatch ? 'on' : 'off'}
        onSelect={(val) => {
          p.onCrossHatch(val === 'on');
        }}
      />
      <DialogSegmentedRow
        label="Outline"
        testId="hatch-outline-row"
        options={OUTLINE_OPTIONS}
        selectedValue={p.outline}
        onSelect={(val) => {
          if (val === 'keep' || val === 'remove') p.onOutline(val);
        }}
      />
      <DialogSegmentedRow
        label="Put on"
        testId="hatch-layer-row"
        options={LAYER_OPTIONS}
        selectedValue={p.putOn}
        onSelect={(val) => {
          if (val === 'same' || val === 'new') p.onPutOn(val);
        }}
      />
    </>
  );
}

/** Floating Hatch fill card matching `svg-out-03-artwork-hatch.html`. */
export function HatchPanel(props: HatchPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const spacingBtnRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: spacingBtnRef,
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });

  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Hatch fill"
      className="hatch-panel"
      data-testid="hatch-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="hatch-panel__hd">
        <h2 className="hatch-panel__title">Hatch fill</h2>
        <span className="hatch-panel__sub" data-testid="hatch-subtitle">
          {props.subtitle}
        </span>
      </div>
      <HatchNumericRows panelProps={props} dialogRef={dialogRef} spacingBtnRef={spacingBtnRef} />
      <HatchSegmentedRows panelProps={props} />
      {props.exceededCap ? (
        <div className="hatch-panel__warn" role="alert" data-testid="hatch-cap-warning">
          Exceeds 20,000 segments — increase spacing.
        </div>
      ) : null}
      <DialogActionButtons
        cancelTestId="hatch-cancel"
        applyTestId="hatch-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
