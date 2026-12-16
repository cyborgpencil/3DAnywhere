import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  isFeatureEnabled,
  type DisplayUnit,
  type ParamFieldSpec,
  type ParamShowWhen,
} from '@3da/core';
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

function ParamAddonSliderNumberInput({
  inputId,
  field,
  val,
  disabled,
  onChangeField,
}: {
  readonly inputId: string;
  readonly field: ParamFieldSpec;
  readonly val: number | string | boolean;
  readonly disabled: boolean;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const step = field.step ?? (field.kind === 'integer' ? 1 : 0.2);
  const shared = {
    step,
    min: field.min,
    max: field.max,
    disabled,
    onChange: (e: { target: { value: string } }) => {
      const raw = e.target.value;
      if (raw.trim() === '') return;
      const num = Number(raw);
      if (Number.isFinite(num)) {
        onChangeField(field.key, field.kind === 'integer' ? Math.round(num) : num);
      }
    },
  };
  const numEl = (
    <input
      id={inputId}
      type="number"
      data-testid={`param-addon-field-${field.key}`}
      value={String(val)}
      {...shared}
    />
  );
  if (field.slider && field.min !== undefined && field.max !== undefined) {
    return (
      <div className="paddon-slider-row">
        <input
          type="range"
          aria-label={field.label}
          data-testid={`param-addon-slider-${field.key}`}
          value={typeof val === 'number' && Number.isFinite(val) ? val : field.min}
          {...shared}
        />
        {numEl}
      </div>
    );
  }
  return numEl;
}

function matchesShowWhen(
  field: ParamFieldSpec,
  values: Readonly<Record<string, number | string | boolean>>,
): boolean {
  const sw = field.showWhen;
  if (!sw) return true;
  const rules: readonly ParamShowWhen[] = 'key' in sw ? [sw] : sw;
  return rules.every((rule) => {
    const val = values[rule.key] ?? '';
    return rule.in.includes(val);
  });
}

function ParamAddonChoiceInput({
  inputId,
  field,
  val,
  disabled,
  onChangeField,
}: {
  readonly inputId: string;
  readonly field: ParamFieldSpec;
  readonly val: number | string | boolean;
  readonly disabled: boolean;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const visibleOpts = (field.options ?? []).filter(
    (opt) => !opt.featureFlag || isFeatureEnabled(opt.featureFlag),
  );
  const disabledNotes = visibleOpts
    .filter((opt) => opt.disabledWhenFlagOff && !isFeatureEnabled(opt.disabledWhenFlagOff))
    .map((opt) => opt.disabledNote)
    .filter((note): note is string => Boolean(note));
  return (
    <>
      <select
        id={inputId}
        data-testid={`param-addon-field-${field.key}`}
        disabled={disabled}
        value={String(val)}
        onChange={(e) => {
          onChangeField(field.key, e.target.value);
        }}
      >
        {visibleOpts.map((opt) => {
          const flagOff =
            opt.disabledWhenFlagOff !== undefined && !isFeatureEnabled(opt.disabledWhenFlagOff);
          return (
            <option key={opt.value} value={opt.value} disabled={flagOff}>
              {flagOff ? `${opt.label} (flag off)` : opt.label}
            </option>
          );
        })}
      </select>
      {disabledNotes.length > 0 ? (
        <div className="paddon-field-note" data-testid={`param-addon-flag-note-${field.key}`}>
          {disabledNotes[0]}
        </div>
      ) : null}
    </>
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
  if (field.kind === 'choice') {
    return (
      <ParamAddonChoiceInput
        inputId={inputId}
        field={field}
        val={val}
        disabled={disabled}
        onChangeField={onChangeField}
      />
    );
  }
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
    <ParamAddonSliderNumberInput
      inputId={inputId}
      field={field}
      val={val}
      disabled={disabled}
      onChangeField={onChangeField}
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
          active={props.helpActiveKey === field.key}
          testId={`param-help-${field.key}`}
          onToggle={() => {
            props.onToggleHelpKey(field.key);
          }}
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
  readonly sectionActions?:
    Readonly<Record<string, readonly ParamSectionAction[] | ParamSectionAction>> | undefined;
  readonly onToggleHelpKey: (key: string) => void;
  readonly bindLongPress: ReturnType<typeof useLongPressHelp>['bindLongPress'];
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const visibleFields = props.fields.filter(
    (f) =>
      (!f.featureFlag || isFeatureEnabled(f.featureFlag)) &&
      (!f.hideWhenFeatureFlag || !isFeatureEnabled(f.hideWhenFeatureFlag)) &&
      matchesShowWhen(f, props.values),
  );
  let prevSection: string | undefined;
  return (
    <div className="paddon-fields-grid">
      {visibleFields.map((field) => {
        const showSection = field.section !== undefined && field.section !== prevSection;
        if (field.section !== undefined) prevSection = field.section;
        const rawAction =
          showSection && field.section ? props.sectionActions?.[field.section] : undefined;
        const actions: readonly ParamSectionAction[] = rawAction
          ? Array.isArray(rawAction)
            ? rawAction
            : [rawAction]
          : [];
        const disabledReason = resolveDisabledReason(field, props.values);
        const disabled = disabledReason !== undefined;
        return (
          <div key={field.key} className="paddon-field-wrap">
            {showSection ? (
              <div className="paddon-section-header">
                <div className="paddon-section-title">{field.section}</div>
                {actions.length > 0 ? (
                  <div className="paddon-section-actions">
                    {actions.map((act) => (
                      <button
                        key={act.testId}
                        type="button"
                        className="paddon-section-action"
                        data-testid={act.testId}
                        data-tooltip={act.tooltip}
                        title={act.tooltip}
                        onClick={act.onClick}
                      >
                        {act.label}
                      </button>
                    ))}
                  </div>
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
