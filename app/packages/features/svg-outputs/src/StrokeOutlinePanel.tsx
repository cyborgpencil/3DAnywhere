import { useRef, type ReactElement } from 'react';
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
  StrokeCapStyle,
  StrokeJoinStyle,
  StrokeLayerTarget,
  StrokeOriginalMode,
} from './strokeOutlineTypes';
import './hatch.css';

export type StrokeOutlinePanelProps = {
  readonly subtitle: string;
  readonly widthMm: number;
  readonly join: StrokeJoinStyle;
  readonly caps: StrokeCapStyle;
  readonly original: StrokeOriginalMode;
  readonly putOn: StrokeLayerTarget;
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
  readonly onOpenField: (key: 'stroke-outline-width') => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
  readonly onJoin: (join: StrokeJoinStyle) => void;
  readonly onCaps: (caps: StrokeCapStyle) => void;
  readonly onOriginal: (mode: StrokeOriginalMode) => void;
  readonly onPutOn: (target: StrokeLayerTarget) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

const JOIN_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'round', label: 'Round', testId: 'stroke-outline-join-round' },
  { value: 'miter', label: 'Miter', testId: 'stroke-outline-join-miter' },
  { value: 'bevel', label: 'Bevel', testId: 'stroke-outline-join-bevel' },
];

const CAPS_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'butt', label: 'Butt', testId: 'stroke-outline-caps-butt' },
  { value: 'round', label: 'Round', testId: 'stroke-outline-caps-round' },
  { value: 'square', label: 'Square', testId: 'stroke-outline-caps-square' },
];

const ORIGINAL_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'keep', label: 'Keep', testId: 'stroke-outline-original-keep' },
  { value: 'remove', label: 'Remove', testId: 'stroke-outline-original-remove' },
];

const LAYER_OPTIONS: readonly DialogSegmentedOption[] = [
  { value: 'same', label: 'Same layer', testId: 'stroke-outline-layer-same' },
  { value: 'new', label: 'New layer', testId: 'stroke-outline-layer-new' },
];

function StrokeOutlineSegmentedRows(props: {
  readonly panelProps: StrokeOutlinePanelProps;
}): ReactElement {
  const { panelProps: p } = props;
  return (
    <>
      <DialogSegmentedRow
        label="Join"
        testId="stroke-outline-join-row"
        options={JOIN_OPTIONS}
        selectedValue={p.join}
        onSelect={(val) => {
          if (val === 'round' || val === 'miter' || val === 'bevel') p.onJoin(val);
        }}
      />
      <DialogSegmentedRow
        label="Caps"
        testId="stroke-outline-caps-row"
        options={CAPS_OPTIONS}
        selectedValue={p.caps}
        onSelect={(val) => {
          if (val === 'butt' || val === 'round' || val === 'square') p.onCaps(val);
        }}
      />
      <DialogSegmentedRow
        label="Original"
        testId="stroke-outline-original-row"
        options={ORIGINAL_OPTIONS}
        selectedValue={p.original}
        onSelect={(val) => {
          if (val === 'keep' || val === 'remove') p.onOriginal(val);
        }}
      />
      <DialogSegmentedRow
        label="Put on"
        testId="stroke-outline-layer-row"
        options={LAYER_OPTIONS}
        selectedValue={p.putOn}
        onSelect={(val) => {
          if (val === 'same' || val === 'new') p.onPutOn(val);
        }}
      />
    </>
  );
}

/** Floating Stroke to outline card matching the Hatch fill panel style. */
export function StrokeOutlinePanel(props: StrokeOutlinePanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const widthBtnRef = useRef<HTMLButtonElement>(null);
  useDialogAutoFocus(dialogRef, {
    initialFocusRef: widthBtnRef,
    trapFocus: Boolean(props.showKeypadButton) && !props.padVisible,
  });

  const applyDisabled = !props.canApply;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Stroke to outline"
      className="hatch-panel"
      data-testid="stroke-outline-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <div className="hatch-panel__hd">
        <h2 className="hatch-panel__title">Stroke to outline</h2>
        <span className="hatch-panel__sub" data-testid="stroke-outline-subtitle">
          {props.subtitle}
        </span>
      </div>
      <DialogNumericRow
        fieldKey="stroke-outline-width"
        label="Width"
        value={mmToDisplay(props.widthMm, props.displayUnit)}
        unit={props.displayUnit}
        precision={props.displayPrecision ?? 0.01}
        isEditing={props.editingFieldKey === 'stroke-outline-width'}
        editingBuffer={props.editingBuffer}
        testId="stroke-outline-width-field"
        inputTestId="stroke-outline-width-input"
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        dialogRef={dialogRef}
        buttonRef={widthBtnRef}
        applyDisabled={applyDisabled}
        onApply={props.onApply}
        onTogglePad={props.onTogglePad}
        onOpenField={() => {
          props.onOpenField('stroke-outline-width');
        }}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <StrokeOutlineSegmentedRows panelProps={props} />
      {props.exceededCap ? (
        <div className="hatch-panel__warn" role="alert" data-testid="stroke-outline-cap-warning">
          Exceeds 20,000 segments — pick fewer paths or widen tolerance.
        </div>
      ) : null}
      <DialogActionButtons
        cancelTestId="stroke-outline-cancel"
        applyTestId="stroke-outline-apply"
        applyDisabled={applyDisabled}
        disabledReason={props.disabledReason}
        readyGlow={props.canApply}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
