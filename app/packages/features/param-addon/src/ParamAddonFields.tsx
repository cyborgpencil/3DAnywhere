import type { ReactElement } from 'react';
import {
  isFeatureEnabled,
  type DisplayUnit,
  type ParamFieldSpec,
  type ParamShowWhen,
} from '@3da/core';
import { OptionHelpBadge, type useLongPressHelp } from '@3da/ui';
import { resolveParamFieldHelp } from './paramFieldHelp';
import { ParamAddonLengthInput, ParamAddonSliderNumberInput } from './ParamAddonNumberInputs';
import { formatParamFieldLabel, isParamFieldMmLength } from './paramUnits';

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
  readonly onFieldHighlightChange?: ((key: string | null) => void) | undefined;
  readonly bindLongPress: ReturnType<typeof useLongPressHelp>['bindLongPress'];
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const {
    field,
    val,
    displayUnit,
    disabled,
    disabledReason,
    onChangeField,
    onFieldHighlightChange,
  } = props;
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
      onPointerEnter={() => {
        onFieldHighlightChange?.(field.key);
      }}
      onPointerLeave={() => {
        onFieldHighlightChange?.(null);
      }}
      onFocus={() => {
        onFieldHighlightChange?.(field.key);
      }}
      onBlur={() => {
        onFieldHighlightChange?.(null);
      }}
      onPointerDown={() => {
        onFieldHighlightChange?.(field.key);
      }}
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
  readonly onFieldHighlightChange?: ((key: string | null) => void) | undefined;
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
              onFieldHighlightChange={props.onFieldHighlightChange}
              bindLongPress={props.bindLongPress}
              onChangeField={props.onChangeField}
            />
          </div>
        );
      })}
    </div>
  );
}
