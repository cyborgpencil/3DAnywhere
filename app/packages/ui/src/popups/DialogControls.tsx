import { useEffect, useRef, type ReactElement, type ReactNode, type RefObject } from 'react';
import { UiIcon } from '../components/Icons';
import { formatNumericValue, type NumberPadKey } from '../numberpad';
import { handleDialogClosedFieldKeyDown, handleDialogFieldKeyDown } from './dialogHooks';
import './popups.css';

export type DialogSegmentedOption = {
  readonly value: string;
  readonly label: string;
  readonly testId?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly tooltip?: string | undefined;
};

function formatFieldDisplay(
  value: number | null,
  precision: number,
  fallbackZero: boolean,
  formatRaw: boolean,
): string {
  const effective = value === null && fallbackZero ? 0 : value;
  if (formatRaw && effective !== null) {
    return String(effective);
  }
  return formatNumericValue(effective, precision);
}

/** Desktop on-demand keypad toggle button next to an active numeric field. */
export function FieldKeypadButton({
  padVisible,
  onTogglePad,
}: {
  readonly padVisible: boolean;
  readonly onTogglePad: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      tabIndex={-1}
      className={`dlg-keypad${padVisible ? ' dlg-keypad--open' : ''}`}
      aria-label="Show number pad"
      aria-pressed={padVisible}
      data-tooltip="Show number pad"
      data-testid="field-keypad-toggle"
      onPointerDown={(e) => {
        e.preventDefault();
      }}
      onClick={onTogglePad}
    >
      <UiIcon name="keypad" size={15} strokeWidth={1.7} />
    </button>
  );
}

type DialogEditingFieldProps = {
  readonly fieldKey: string;
  readonly label: string;
  readonly tooltip?: string | undefined;
  readonly labelTrailing?: ReactNode | undefined;
  readonly unit: string;
  readonly fieldClass: string;
  readonly editingBuffer: string;
  readonly testId: string;
  readonly inputTestId?: string | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef?: RefObject<HTMLElement | null> | undefined;
  readonly buttonRef?: RefObject<HTMLButtonElement | null> | undefined;
  readonly applyDisabled?: boolean | undefined;
  readonly onApply?: (() => void) | undefined;
  readonly onOpenField?: ((key: string) => void) | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

function DialogEditingField({
  fieldKey,
  label,
  tooltip,
  labelTrailing,
  unit,
  fieldClass,
  editingBuffer,
  testId,
  inputTestId,
  showKeypadButton,
  padVisible,
  dialogRef,
  applyDisabled,
  onApply,
  onOpenField,
  onTogglePad,
  onPadKey,
  onPadNext,
  onPadDone,
}: DialogEditingFieldProps): ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!padVisible) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [padVisible]);

  return (
    <div className="dlg-row" data-tooltip={tooltip}>
      <label className="dlg-row__label dlg-row__label--with-help">
        <span>{label}</span>
        {labelTrailing}
      </label>
      <div className="dlg-row__ctrl">
        <div className={fieldClass} data-testid={testId}>
          <input
            ref={inputRef}
            type="text"
            inputMode="none"
            className="dlg-field__input"
            aria-label={label}
            value={editingBuffer}
            autoFocus
            onChange={() => undefined}
            onKeyDown={(e) => {
              handleDialogFieldKeyDown(e, onPadKey, onPadNext, onPadDone, {
                isDesktop: Boolean(showKeypadButton),
                padVisible: Boolean(padVisible),
                applyDisabled,
                onApply,
                onOpenField,
                dialogRef,
              });
            }}
            data-dialog-field-key={fieldKey}
            data-testid={inputTestId ?? `popup-input-${fieldKey}`}
          />
          {unit ? <span className="dlg-field__unit">{unit}</span> : null}
        </div>
        {showKeypadButton && onTogglePad ? (
          <FieldKeypadButton padVisible={Boolean(padVisible)} onTogglePad={onTogglePad} />
        ) : null}
      </div>
    </div>
  );
}

export type DialogNumericRowProps = {
  readonly fieldKey: string;
  readonly label: string;
  readonly tooltip?: string | undefined;
  readonly labelTrailing?: ReactNode | undefined;
  readonly value: number | null;
  readonly unit: string;
  readonly precision: number;
  readonly locked?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly fallbackZero?: boolean | undefined;
  readonly formatRaw?: boolean | undefined;
  readonly highlighted?: boolean | undefined;
  readonly isEditing: boolean;
  readonly editingBuffer: string;
  readonly testId: string;
  readonly inputTestId?: string | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly dialogRef?: RefObject<HTMLElement | null> | undefined;
  readonly buttonRef?: RefObject<HTMLButtonElement | null> | undefined;
  readonly applyDisabled?: boolean | undefined;
  readonly onApply?: (() => void) | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: string) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

/** Shared label + right-aligned NumberPad field row for ToolPopup and ExtrudePanel. */
export function DialogNumericRow(props: DialogNumericRowProps): ReactElement {
  const localButtonRef = useRef<HTMLButtonElement>(null);
  const buttonRef = props.buttonRef ?? localButtonRef;
  const wasEditingRef = useRef(props.isEditing);
  useEffect(() => {
    if (wasEditingRef.current && !props.isEditing && props.showKeypadButton) {
      const current = document.activeElement;
      if (current === null || current === document.body) {
        buttonRef.current?.focus({ preventScroll: true });
      }
    }
    wasEditingRef.current = props.isEditing;
  }, [props.isEditing, props.showKeypadButton, buttonRef]);

  const fallbackZero = props.fallbackZero ?? true;
  const readOnly = props.readOnly ?? false;
  const locked = props.locked ?? false;
  const formatted = formatFieldDisplay(
    props.value,
    props.precision,
    fallbackZero,
    props.formatRaw ?? false,
  );
  const isEmpty = !props.isEditing && !fallbackZero && props.value === null;
  const fieldClass = `dlg-field${props.isEditing || props.highlighted ? ' dlg-field--act' : ''}${locked && !props.isEditing ? ' dlg-field--locked' : ''}${isEmpty ? ' dlg-field--empty' : ''}${readOnly ? ' dlg-field--ro' : ''}`;
  const unitText = props.unit && props.unit !== '°' ? ` ${props.unit}` : props.unit;

  if (props.isEditing && !readOnly) {
    return <DialogEditingField {...props} fieldClass={fieldClass} />;
  }

  return (
    <div className="dlg-row" data-tooltip={props.tooltip}>
      <span className="dlg-row__label dlg-row__label--with-help">
        <span>{props.label}</span>
        {props.labelTrailing}
      </span>
      <button
        ref={buttonRef}
        type="button"
        className={fieldClass}
        disabled={readOnly}
        onClick={() => {
          props.onOpenField(props.fieldKey);
        }}
        onKeyDown={(e) => {
          handleDialogClosedFieldKeyDown(e, {
            fieldKey: props.fieldKey,
            readOnly,
            isDesktop: Boolean(props.showKeypadButton),
            applyDisabled: props.applyDisabled,
            onApply: props.onApply,
            onOpenField: props.onOpenField,
            onPadKey: props.onPadKey,
          });
        }}
        data-dialog-field-key={readOnly ? undefined : props.fieldKey}
        data-testid={props.testId}
      >
        <span>
          {formatted}
          {unitText}
        </span>
        {locked ? <UiIcon name="lock" size={11} color="#ff8a3d" strokeWidth={2.2} /> : null}
      </button>
    </div>
  );
}

function DialogSegOptionButton({
  opt,
  selected,
  readOnly,
  onSelect,
}: {
  readonly opt: DialogSegmentedOption;
  readonly selected: boolean;
  readonly readOnly: boolean;
  readonly onSelect?: ((value: string) => void) | undefined;
}): ReactElement {
  if (readOnly) {
    return (
      <span
        className={`dlg-seg__opt dlg-seg__opt--ro${selected ? ' dlg-seg__opt--sel' : ' dlg-seg__opt--muted'}`}
        data-selected={selected ? 'true' : 'false'}
        data-testid={opt.testId}
      >
        {opt.label}
      </span>
    );
  }
  const btn = (
    <button
      type="button"
      className={`dlg-seg__opt${selected ? ' dlg-seg__opt--sel' : ''}`}
      aria-pressed={selected}
      disabled={opt.disabled}
      data-tooltip={opt.tooltip}
      onClick={() => {
        onSelect?.(opt.value);
      }}
      data-testid={opt.testId}
    >
      {opt.label}
    </button>
  );
  if (opt.disabled && opt.tooltip) {
    return (
      <span className="btn-tip-slot" data-tooltip={opt.tooltip}>
        {btn}
      </span>
    );
  }
  return btn;
}

/** Shared horizontal label + segmented-control row (optional trailing control e.g. flip). */
export function DialogSegmentedRow({
  label,
  tooltip,
  labelTrailing,
  options,
  selectedValue,
  readOnly = false,
  testId,
  dataResult,
  onSelect,
  trailing,
}: {
  readonly label: string;
  readonly tooltip?: string | undefined;
  readonly labelTrailing?: ReactNode | undefined;
  readonly options: readonly DialogSegmentedOption[];
  readonly selectedValue: string;
  readonly readOnly?: boolean | undefined;
  readonly testId?: string | undefined;
  readonly dataResult?: string | undefined;
  readonly onSelect?: ((value: string) => void) | undefined;
  readonly trailing?: ReactNode | undefined;
}): ReactElement {
  return (
    <div className="dlg-row" data-tooltip={tooltip}>
      <span className="dlg-row__label dlg-row__label--with-help">
        <span>{label}</span>
        {labelTrailing}
      </span>
      <div className="dlg-row__ctrl">
        <div
          className="dlg-seg"
          role={readOnly ? undefined : 'group'}
          aria-label={label}
          data-testid={testId}
          data-result={dataResult}
        >
          {options.map((opt) => (
            <DialogSegOptionButton
              key={opt.value}
              opt={opt}
              selected={opt.value === selectedValue}
              readOnly={readOnly}
              onSelect={onSelect}
            />
          ))}
        </div>
        {trailing}
      </div>
    </div>
  );
}

/** Shared v2 bottom Cancel / OK action buttons for ToolPopup and ExtrudePanel. */
export function DialogActionButtons({
  onCancel,
  onApply,
  applyDisabled = false,
  disabledTooltip,
  disabledReason,
  readyGlow = false,
  cancelTestId,
  applyTestId,
  cancelLabel = 'Cancel',
  applyLabel = 'OK',
}: {
  readonly cancelLabel?: string | undefined;
  readonly applyLabel?: string | undefined;
  readonly onCancel: () => void;
  readonly onApply: () => void;
  readonly applyDisabled?: boolean | undefined;
  readonly disabledTooltip?: string | undefined;
  readonly disabledReason?: string | undefined;
  readonly readyGlow?: boolean | undefined;
  readonly cancelTestId: string;
  readonly applyTestId: string;
}): ReactElement {
  const disabledTip = disabledTooltip ?? disabledReason ?? 'OK: resolve conflict first';
  const okBtn = (
    <button
      type="button"
      className={`dlg-btn dlg-btn--ok${readyGlow && !applyDisabled ? ' dlg-btn--ok-glow' : ''}`}
      data-tooltip={applyDisabled ? undefined : `${applyLabel} (Enter)`}
      disabled={applyDisabled}
      aria-disabled={applyDisabled}
      onPointerDown={(e) => {
        e.preventDefault();
      }}
      onClick={onApply}
      data-testid={applyTestId}
    >
      <UiIcon name="check" size={14} strokeWidth={2.5} />
      <span>{applyLabel}</span>
    </button>
  );
  return (
    <div className="dlg-btns">
      <button
        type="button"
        className="dlg-btn dlg-btn--no"
        data-tooltip={`${cancelLabel} (Esc)`}
        onPointerDown={(e) => {
          e.preventDefault();
        }}
        onClick={onCancel}
        data-testid={cancelTestId}
      >
        <UiIcon name="x" size={14} strokeWidth={2.5} />
        <span>{cancelLabel}</span>
      </button>
      {applyDisabled ? (
        <span className="btn-tip-slot" data-tooltip={disabledTip}>
          {okBtn}
        </span>
      ) : (
        okBtn
      )}
    </div>
  );
}
