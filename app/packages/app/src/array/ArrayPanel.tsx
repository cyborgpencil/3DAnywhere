import { useRef, type ReactElement } from 'react';
import type { LinearArrayParams } from '@3da/sketch';
import {
  DialogActionButtons,
  DialogSegmentedRow,
  handleDialogContainerKeyDown,
  useDialogAutoFocus,
} from '@3da/ui';
import './array-panel.css';

export type ArrayPanelProps = {
  readonly params: LinearArrayParams;
  readonly copies: number;
  readonly selectedCount: number;
  readonly unitLabel: string;
  readonly onChange: (patch: Partial<LinearArrayParams>) => void;
  readonly onApply: () => void;
  readonly onCancel: () => void;
};

type FieldKey = keyof LinearArrayParams;

const FIELDS: readonly {
  readonly key: FieldKey;
  readonly label: string;
  readonly unit: 'count' | 'length' | 'deg';
  readonly testId: string;
}[] = [
  { key: 'countX', label: 'Count X', unit: 'count', testId: 'array-count-x' },
  { key: 'spacingXMm', label: 'Spacing X', unit: 'length', testId: 'array-spacing-x' },
  { key: 'countY', label: 'Count Y', unit: 'count', testId: 'array-count-y' },
  { key: 'spacingYMm', label: 'Spacing Y', unit: 'length', testId: 'array-spacing-y' },
  { key: 'angleDeg', label: 'Angle', unit: 'deg', testId: 'array-angle' },
];

function ArrayNumberRow(props: {
  readonly field: (typeof FIELDS)[number];
  readonly value: number;
  readonly unitLabel: string;
  readonly inputRef?: React.RefObject<HTMLInputElement | null> | undefined;
  readonly onChange: (value: number) => void;
}): ReactElement {
  const { field } = props;
  const unit = field.unit === 'count' ? '' : field.unit === 'deg' ? '°' : props.unitLabel;
  return (
    <div className="dlg-row">
      <label className="dlg-row__label" htmlFor={field.testId}>
        {field.label}
      </label>
      <div className="dlg-row__ctrl">
        <div className="dlg-field array-field">
          <input
            ref={props.inputRef}
            id={field.testId}
            type="number"
            className="dlg-field__input array-field__input"
            step={field.unit === 'count' ? 1 : 0.5}
            min={field.unit === 'count' ? 1 : undefined}
            value={Number.isFinite(props.value) ? props.value : 0}
            data-testid={field.testId}
            onChange={(e) => {
              const next = e.currentTarget.valueAsNumber;
              if (Number.isFinite(next)) props.onChange(next);
            }}
          />
          {unit ? <span className="dlg-field__unit">{unit}</span> : null}
        </div>
      </div>
    </div>
  );
}

/** Floating Array card (frame `spb2-10-array-tool-sketch`): Linear grid of the selected geometry. */
export function ArrayPanel(props: ArrayPanelProps): ReactElement {
  const dialogRef = useRef<HTMLElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  useDialogAutoFocus(dialogRef, { initialFocusRef: firstRef, onEscape: props.onCancel });
  const applyDisabled = props.copies < 1;
  return (
    <section
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Array options"
      className="dlg-card array-panel"
      data-testid="array-panel"
      onKeyDown={(e) => {
        handleDialogContainerKeyDown(e, applyDisabled, props.onApply);
      }}
    >
      <DialogSegmentedRow
        label="Type"
        testId="array-type"
        options={[
          { value: 'linear', label: 'Linear', testId: 'array-type-linear' },
          {
            value: 'circular',
            label: 'Circular',
            testId: 'array-type-circular',
            disabled: true,
            tooltip: 'Circular: coming later',
          },
        ]}
        selectedValue="linear"
        onSelect={() => undefined}
      />
      {FIELDS.map((field) => (
        <ArrayNumberRow
          key={field.key}
          field={field}
          value={props.params[field.key]}
          unitLabel={props.unitLabel}
          inputRef={field.key === 'countX' ? firstRef : undefined}
          onChange={(value) => {
            props.onChange({ [field.key]: value });
          }}
        />
      ))}
      <div className="array-summary" data-testid="array-summary">
        {String(props.selectedCount)} {props.selectedCount === 1 ? 'shape' : 'shapes'} ·{' '}
        <b>{String(props.copies)}</b> {props.copies === 1 ? 'copy' : 'copies'}
      </div>
      <DialogActionButtons
        onCancel={props.onCancel}
        onApply={props.onApply}
        applyDisabled={applyDisabled}
        disabledReason="OK: set Count X or Count Y above 1"
        cancelTestId="array-cancel"
        applyTestId="array-apply"
      />
    </section>
  );
}
