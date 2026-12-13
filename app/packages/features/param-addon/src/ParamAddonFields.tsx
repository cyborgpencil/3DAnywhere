import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { DisplayUnit, ParamFieldSpec } from '@3da/core';
import { OptionHelpBadge, type useLongPressHelp } from '@3da/ui';
import { resolveParamFieldHelp } from './paramFieldHelp';
import {
  formatParamFieldLabel,
  isParamFieldMmLength,
  mmToParamDisplay,
  paramDisplayToMm,
} from './paramUnits';

function matchesDisabledRule(
  rule: NonNullable<ParamFieldSpec['disabledWhen']>,
  values: Readonly<Record<string, number | string | boolean>>,
): boolean {
  const dep = values[rule.key];
  if (rule.equals !== undefined && dep === rule.equals) return true;
  if (rule.notEquals !== undefined && dep !== rule.notEquals) return true;
  return false;
}

function resolveDisabledReason(
  field: ParamFieldSpec,
  values: Readonly<Record<string, number | string | boolean>>,
): string | undefined {
  if (field.disabledWhen && matchesDisabledRule(field.disabledWhen, values)) {
    return field.disabledWhen.reason;
  }
  if (field.disabledWhenAny) {
    const matched = field.disabledWhenAny.find((rule) => matchesDisabledRule(rule, values));
    if (matched) return matched.reason;
  }
  return undefined;
}

function ParamAddonLengthInput(props: {
  readonly inputId: string;
  readonly field: ParamFieldSpec;
  readonly valMm: number;
  readonly displayUnit: DisplayUnit;
  readonly disabled: boolean;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const { inputId, field, valMm, displayUnit, disabled, onChangeField } = props;
  const [editingText, setEditingText] = useState<string | null>(null);
  const prevUnitRef = useRef<DisplayUnit>(displayUnit);
  const lastEmittedMmRef = useRef<number>(valMm);

  useEffect(() => {
    if (Math.abs(valMm - lastEmittedMmRef.current) > 1e-6) {
      lastEmittedMmRef.current = valMm;
      setEditingText(null);
    }
  }, [valMm]);

  useEffect(() => {
    const prevUnit = prevUnitRef.current;
    if (prevUnit === displayUnit) return;
    prevUnitRef.current = displayUnit;
    if (editingText !== null) {
      const parsed = Number(editingText);
      if (Number.isFinite(parsed)) {
        const mm = paramDisplayToMm(parsed, prevUnit);
        setEditingText(String(mmToParamDisplay(mm, displayUnit)));
      }
    }
  }, [displayUnit, editingText]);

  const minVal = field.min !== undefined ? mmToParamDisplay(field.min, displayUnit) : undefined;
  const maxVal = field.max !== undefined ? mmToParamDisplay(field.max, displayUnit) : undefined;
  const baseStep = field.step ?? 0.2;
  const stepVal =
    displayUnit === 'in' ? Math.max(0.005, Math.round((baseStep / 25.4) * 1000) / 1000) : baseStep;
  const shown = editingText !== null ? editingText : String(mmToParamDisplay(valMm, displayUnit));

  return (
    <input
      id={inputId}
      type="number"
      step={stepVal}
      min={minVal}
      max={maxVal}
      data-testid={`param-addon-field-${field.key}`}
      disabled={disabled}
      value={shown}
      onFocus={() => {
        lastEmittedMmRef.current = valMm;
        setEditingText(String(mmToParamDisplay(valMm, displayUnit)));
      }}
      onBlur={() => {
        setEditingText(null);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setEditingText(raw);
        const num = Number(raw);
        if (raw.trim() !== '' && Number.isFinite(num)) {
          const nextMm = paramDisplayToMm(num, displayUnit);
          lastEmittedMmRef.current = nextMm;
          onChangeField(field.key, nextMm);
        }
      }}
    />
  );
}

function ParamAddonChoiceControl(props: {
  readonly field: ParamFieldSpec;
  readonly val: string;
  readonly labelText: string;
  readonly cls: string;
  readonly disabled: boolean;
  readonly helpText: string;
  readonly title: string;
  readonly helpActive: boolean;
  readonly onToggleHelp: () => void;
  readonly bindLongPress: ReturnType<typeof useLongPressHelp>['bindLongPress'];
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const inputId = `param-addon-input-${props.field.key}`;
  return (
    <div
      className={props.cls}
      title={props.title}
      data-tooltip={props.title}
      {...props.bindLongPress({
        key: props.field.key,
        title: props.labelText,
        text: props.helpText,
      })}
    >
      <div className="paddon-field__top">
        <label htmlFor={inputId}>{props.labelText}</label>
        <OptionHelpBadge
          label={props.labelText}
          helpText={props.helpText}
          active={props.helpActive}
          testId={`param-help-${props.field.key}`}
          onToggle={props.onToggleHelp}
        />
      </div>
      <select
        id={inputId}
        data-testid={`param-addon-field-${props.field.key}`}
        disabled={props.disabled}
        value={props.val}
        onChange={(e) => {
          props.onChangeField(props.field.key, e.target.value);
        }}
      >
        {(props.field.options ?? []).map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function ParamAddonInputControl({
  inputId,
  field,
  val,
  displayUnit,
  disabled,
  onChangeField,
}: {
  readonly inputId: string;
  readonly field: ParamFieldSpec;
  readonly val: number | string | boolean;
  readonly displayUnit: DisplayUnit;
  readonly disabled: boolean;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  if (field.kind === 'boolean') {
    return (
      <input
        id={inputId}
        type="checkbox"
        data-testid={`param-addon-field-${field.key}`}
        disabled={disabled}
        checked={val === true}
        onChange={(e) => {
          onChangeField(field.key, e.target.checked);
        }}
      />
    );
  }
  if (isParamFieldMmLength(field)) {
    return (
      <ParamAddonLengthInput
        inputId={inputId}
        field={field}
        valMm={typeof val === 'number' && Number.isFinite(val) ? val : 0}
        displayUnit={displayUnit}
        disabled={disabled}
        onChangeField={onChangeField}
      />
    );
  }
  return (
    <input
      id={inputId}
      type="number"
      step={field.step ?? (field.kind === 'integer' ? 1 : 0.2)}
      min={field.min}
      max={field.max}
      data-testid={`param-addon-field-${field.key}`}
      disabled={disabled}
      value={String(val)}
      onChange={(e) => {
        const num = Number(e.target.value);
        if (Number.isFinite(num)) {
          onChangeField(field.key, field.kind === 'integer' ? Math.round(num) : num);
        }
      }}
    />
  );
}

function ParamAddonFieldControl(props: {
  readonly field: ParamFieldSpec;
  readonly val: number | string | boolean;
  readonly displayUnit: DisplayUnit;
  readonly disabled: boolean;
  readonly disabledReason: string | undefined;
  readonly helpActiveKey: string | null;
  readonly onToggleHelpKey: (key: string) => void;
  readonly bindLongPress: ReturnType<typeof useLongPressHelp>['bindLongPress'];
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const { field, val, displayUnit, disabled, disabledReason, onChangeField } = props;
  const cls = `paddon-field${disabled ? ' paddon-field--disabled' : ''}`;
  const labelText = formatParamFieldLabel(field, displayUnit);
  const helpText = resolveParamFieldHelp(field, displayUnit);
  const tooltipText = disabledReason ? `${disabledReason} · ${helpText}` : helpText;
  const helpActive = props.helpActiveKey === field.key;
  const onToggleHelp = () => {
    props.onToggleHelpKey(field.key);
  };
  if (field.kind === 'choice') {
    return (
      <ParamAddonChoiceControl
        field={field}
        val={String(val)}
        labelText={labelText}
        cls={cls}
        disabled={disabled}
        helpText={helpText}
        title={tooltipText}
        helpActive={helpActive}
        onToggleHelp={onToggleHelp}
        bindLongPress={props.bindLongPress}
        onChangeField={onChangeField}
      />
    );
  }
  const inputId = `param-addon-input-${field.key}`;
  return (
    <div
      className={cls}
      title={tooltipText}
      data-tooltip={tooltipText}
      {...props.bindLongPress({ key: field.key, title: labelText, text: helpText })}
    >
      <div className="paddon-field__top">
        <label htmlFor={inputId}>{labelText}</label>
        <OptionHelpBadge
          label={labelText}
          helpText={helpText}
          active={helpActive}
          testId={`param-help-${field.key}`}
          onToggle={onToggleHelp}
        />
      </div>
      <ParamAddonInputControl
        inputId={inputId}
        field={field}
        val={val}
        displayUnit={displayUnit}
        disabled={disabled}
        onChangeField={onChangeField}
      />
    </div>
  );
}

export type ParamSectionAction = {
  readonly label: string;
  readonly testId: string;
  readonly tooltip: string;
  readonly onClick: () => void;
};

export function ParamAddonFieldsGrid(props: {
  readonly fields: readonly ParamFieldSpec[];
  readonly values: Readonly<Record<string, number | string | boolean>>;
  readonly displayUnit: DisplayUnit;
  readonly helpActiveKey: string | null;
  readonly sectionActions?: Readonly<Record<string, ParamSectionAction>> | undefined;
  readonly onToggleHelpKey: (key: string) => void;
  readonly bindLongPress: ReturnType<typeof useLongPressHelp>['bindLongPress'];
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  let prevSection: string | undefined;
  return (
    <div className="paddon-fields-grid">
      {props.fields.map((field) => {
        const showSection = field.section !== undefined && field.section !== prevSection;
        if (field.section !== undefined) prevSection = field.section;
        const sectionAction =
          showSection && field.section ? props.sectionActions?.[field.section] : undefined;
        const disabledReason = resolveDisabledReason(field, props.values);
        const disabled = disabledReason !== undefined;
        return (
          <div key={field.key} className="paddon-field-wrap">
            {showSection ? (
              <div className="paddon-section-header">
                <div className="paddon-section-title">{field.section}</div>
                {sectionAction ? (
                  <button
                    type="button"
                    className="paddon-section-action"
                    data-testid={sectionAction.testId}
                    data-tooltip={sectionAction.tooltip}
                    title={sectionAction.tooltip}
                    onClick={sectionAction.onClick}
                  >
                    {sectionAction.label}
                  </button>
                ) : null}
              </div>
            ) : null}
            <ParamAddonFieldControl
              field={field}
              val={props.values[field.key] ?? field.defaultValue}
              displayUnit={props.displayUnit}
              disabled={disabled}
              disabledReason={disabledReason}
              helpActiveKey={props.helpActiveKey}
              onToggleHelpKey={props.onToggleHelpKey}
              bindLongPress={props.bindLongPress}
              onChangeField={props.onChangeField}
            />
          </div>
        );
      })}
    </div>
  );
}
