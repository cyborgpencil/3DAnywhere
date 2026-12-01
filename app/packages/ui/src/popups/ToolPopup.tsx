import { useRef, type ReactElement } from 'react';
import type { ParamFieldState, ParamSchema } from '@3da/core';
import type { NumberPadKey } from '../numberpad';
import { DialogActionButtons, DialogNumericRow, DialogSegmentedRow } from './DialogControls';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from './dialogHooks';
import {
  PopupConstrainGrid,
  PopupOverConstraintBanner,
  PopupPicksSection,
  type ConstrainGridProps,
  type OverConstraintBannerProps,
  type PopupPickItem,
} from './PopupExtraSections';
import './popups.css';

export type PopupPosition = {
  readonly x: number;
  readonly y: number;
};

export type ToolPopupProps = {
  readonly title: string;
  readonly params: ParamSchema;
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly readyToApply: boolean;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly displayUnit: string;
  readonly displayPrecision?: number | undefined;
  readonly picks?: readonly PopupPickItem[] | undefined;
  readonly constrainGrid?: ConstrainGridProps | undefined;
  readonly overConstraint?: OverConstraintBannerProps | undefined;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onApply: () => void;
  readonly onCancel: () => void;
  readonly onOpenField: (key: string) => void;
  readonly onSelectOption?: ((key: string, value: string) => void) | undefined;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
};

const SIZE_KEYS = new Set([
  'value',
  'precision',
  'length',
  'angle',
  'width',
  'height',
  'diameter',
  'radius',
  'sweep',
]);
const LOCATION_KEYS = new Set(['x', 'y', 'startX', 'startY', 'centerX', 'centerY']);

function getFieldUnit(
  key: string,
  kind: 'length' | 'angle' | 'number',
  displayUnit: string,
): string {
  if (kind === 'angle') {
    return '°';
  }
  if (key === 'precision') {
    return '';
  }
  return kind === 'length' ? displayUnit : '';
}

function PopupFieldList({
  items,
  paramValues,
  editingFieldKey,
  editingBuffer,
  displayUnit,
  displayPrecision,
  readOnlyFieldKeys,
  showKeypadButton,
  padVisible,
  onTogglePad,
  onOpenField,
  onPadKey,
  onPadNext,
  onPadDone,
}: {
  readonly items: readonly Extract<ParamSchema[number], { kind: 'length' | 'angle' | 'number' }>[];
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly editingFieldKey: string | null;
  readonly editingBuffer: string;
  readonly displayUnit: string;
  readonly displayPrecision: number;
  readonly readOnlyFieldKeys?: ReadonlySet<string> | undefined;
  readonly showKeypadButton?: boolean | undefined;
  readonly padVisible?: boolean | undefined;
  readonly onTogglePad?: (() => void) | undefined;
  readonly onOpenField: (key: string) => void;
  readonly onPadKey: (key: NumberPadKey) => void;
  readonly onPadNext: () => void;
  readonly onPadDone: () => void;
}): ReactElement | null {
  if (items.length === 0) {
    return null;
  }
  return (
    <>
      {items.map((p) => {
        const state = paramValues[p.key];
        const numericVal = typeof state?.value === 'number' ? state.value : null;
        return (
          <DialogNumericRow
            key={p.key}
            fieldKey={p.key}
            label={p.label}
            value={numericVal}
            unit={getFieldUnit(p.key, p.kind, displayUnit)}
            precision={p.kind === 'angle' ? 0.01 : displayPrecision}
            locked={Boolean(state?.locked)}
            readOnly={Boolean(readOnlyFieldKeys?.has(p.key))}
            fallbackZero
            formatRaw={p.key === 'precision'}
            isEditing={editingFieldKey === p.key}
            editingBuffer={editingBuffer}
            testId={`popup-field-${p.key}`}
            inputTestId={`popup-input-${p.key}`}
            showKeypadButton={showKeypadButton}
            padVisible={padVisible}
            onTogglePad={onTogglePad}
            onOpenField={onOpenField}
            onPadKey={onPadKey}
            onPadNext={onPadNext}
            onPadDone={onPadDone}
          />
        );
      })}
    </>
  );
}

function PopupEnumSection({
  params,
  paramValues,
  onSelectOption,
}: {
  readonly params: readonly Extract<ParamSchema[number], { kind: 'enum' }>[];
  readonly paramValues: Readonly<Record<string, ParamFieldState>>;
  readonly onSelectOption?: ((key: string, value: string) => void) | undefined;
}): ReactElement {
  return (
    <>
      {params.map((p) => {
        const selectedVal =
          typeof paramValues[p.key]?.value === 'string'
            ? String(paramValues[p.key]?.value)
            : p.defaultValue;
        return (
          <DialogSegmentedRow
            key={p.key}
            label={p.label}
            selectedValue={selectedVal}
            options={p.options.map((opt) => ({
              value: opt.value,
              label: opt.label,
              testId: `popup-option-${p.key}-${opt.value}`,
            }))}
            onSelect={(val) => {
              onSelectOption?.(p.key, val);
            }}
          />
        );
      })}
    </>
  );
}

/** Main UI v2 floating sketch tool dialog near the top-left of the canvas (no title or collapse). */
export function ToolPopup(props: ToolPopupProps): ReactElement {
  const popupRef = useRef<HTMLElement>(null);
  useDialogAutoFocus(popupRef);
  const sizeParams = props.params.filter(
    (p): p is Extract<typeof p, { kind: 'length' | 'angle' | 'number' }> =>
      p.kind !== 'boolean' && p.kind !== 'enum' && SIZE_KEYS.has(p.key),
  );
  const locationParams = props.params.filter(
    (p): p is Extract<typeof p, { kind: 'length' | 'angle' | 'number' }> =>
      p.kind !== 'boolean' && p.kind !== 'enum' && LOCATION_KEYS.has(p.key),
  );
  const enumParams = props.params.filter(
    (p): p is Extract<typeof p, { kind: 'enum' }> => p.kind === 'enum',
  );
  const applyBlocked = props.overConstraint !== undefined;

  return (
    <section
      ref={popupRef}
      tabIndex={-1}
      role="dialog"
      className="dlg-card pop"
      aria-label={`${props.title} options`}
      data-testid="tool-popup"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyBlocked, props.onApply);
      }}
    >
      <PopupFieldList
        items={sizeParams}
        paramValues={props.paramValues}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        displayUnit={props.displayUnit}
        displayPrecision={props.displayPrecision ?? 0.01}
        readOnlyFieldKeys={props.readOnlyFieldKeys}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <PopupFieldList
        items={locationParams}
        paramValues={props.paramValues}
        editingFieldKey={props.editingFieldKey}
        editingBuffer={props.editingBuffer}
        displayUnit={props.displayUnit}
        displayPrecision={props.displayPrecision ?? 0.01}
        readOnlyFieldKeys={props.readOnlyFieldKeys}
        showKeypadButton={props.showKeypadButton}
        padVisible={props.padVisible}
        onTogglePad={props.onTogglePad}
        onOpenField={props.onOpenField}
        onPadKey={props.onPadKey}
        onPadNext={props.onPadNext}
        onPadDone={props.onPadDone}
      />
      <PopupPicksSection picks={props.picks} />
      <PopupConstrainGrid grid={props.constrainGrid} />
      <PopupEnumSection
        params={enumParams}
        paramValues={props.paramValues}
        onSelectOption={props.onSelectOption}
      />
      <PopupOverConstraintBanner banner={props.overConstraint} />
      <DialogActionButtons
        cancelTestId="tool-popup-cancel"
        applyTestId="tool-popup-apply"
        applyDisabled={applyBlocked}
        readyGlow={props.readyToApply && !applyBlocked}
        onCancel={props.onCancel}
        onApply={props.onApply}
      />
    </section>
  );
}
