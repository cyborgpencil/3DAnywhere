import { useState, type ReactElement } from 'react';
import type { ParamFieldSpec, ParametricObjectDefinition, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';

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

function ParamAddonFieldControl(props: {
  readonly field: ParamFieldSpec;
  readonly val: number | string | boolean;
  readonly disabled: boolean;
  readonly title: string | undefined;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  const { field, val, disabled, title, onChangeField } = props;
  const cls = `paddon-field${disabled ? ' paddon-field--disabled' : ''}`;
  if (field.kind === 'choice') {
    return (
      <label className={cls} title={title}>
        <span>{field.label}</span>
        <select
          data-testid={`param-addon-field-${field.key}`}
          disabled={disabled}
          value={String(val)}
          onChange={(e) => {
            onChangeField(field.key, e.target.value);
          }}
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (field.kind === 'boolean') {
    return (
      <label className={cls} title={title}>
        <span>{field.label}</span>
        <input
          type="checkbox"
          data-testid={`param-addon-field-${field.key}`}
          disabled={disabled}
          checked={val === true}
          onChange={(e) => {
            onChangeField(field.key, e.target.checked);
          }}
        />
      </label>
    );
  }
  return (
    <label className={cls} title={title}>
      <span>{field.label}</span>
      <input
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
    </label>
  );
}

function ParamAddonFieldsGrid(props: {
  readonly fields: readonly ParamFieldSpec[];
  readonly values: Readonly<Record<string, number | string | boolean>>;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  let prevSection: string | undefined;
  return (
    <div className="paddon-fields-grid">
      {props.fields.map((field) => {
        const showSection = field.section !== undefined && field.section !== prevSection;
        if (field.section !== undefined) prevSection = field.section;
        const disabledReason = resolveDisabledReason(field, props.values);
        const disabled = disabledReason !== undefined;
        return (
          <div key={field.key} className="paddon-field-wrap">
            {showSection ? <div className="paddon-section-title">{field.section}</div> : null}
            <ParamAddonFieldControl
              field={field}
              val={props.values[field.key] ?? field.defaultValue}
              disabled={disabled}
              title={disabledReason ?? field.helpText}
              onChangeField={props.onChangeField}
            />
          </div>
        );
      })}
    </div>
  );
}

function ParamAddonSummaryBox(props: { readonly plan: ParametricPlanResult }): ReactElement {
  if (props.plan.errors.length > 0) {
    return (
      <div className="paddon-error" role="status" data-testid="param-addon-validation-error">
        {props.plan.errors[0]}
      </div>
    );
  }
  return (
    <div className="paddon-summary" data-testid="param-addon-summary">
      {props.plan.summaryLines.map((line, i) => (
        <div key={i}>{line}</div>
      ))}
      {props.plan.warnings.map((warn, i) => (
        <div key={`w-${String(i)}`} className="paddon-warn-text">
          {warn}
        </div>
      ))}
    </div>
  );
}

function ParamAddonPresetsBar(props: {
  readonly presets: NonNullable<ParametricObjectDefinition['presets']>;
  readonly onApplyPreset: (presetValues: ParametricValues) => void;
}): ReactElement {
  return (
    <div className="paddon-presets" role="group" aria-label="Presets">
      {props.presets.map((preset) => (
        <button
          key={preset.id}
          type="button"
          className="paddon-preset-chip"
          data-testid={`param-addon-preset-${preset.id}`}
          onClick={() => {
            props.onApplyPreset(preset.values);
          }}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

function ParamAddonSaveRow(props: {
  readonly saveName: string;
  readonly onChangeName: (v: string) => void;
  readonly onConfirm: () => void;
}): ReactElement {
  return (
    <div className="paddon-save-row">
      <input
        type="text"
        className="paddon-save-input"
        data-testid="param-addon-save-name"
        value={props.saveName}
        onChange={(e) => {
          props.onChangeName(e.target.value);
        }}
      />
      <button
        type="button"
        className="paddon-btn paddon-btn--primary"
        data-testid="param-addon-save-confirm"
        disabled={!props.saveName.trim()}
        onClick={props.onConfirm}
      >
        Save
      </button>
    </div>
  );
}

function ParamAddonFormHeader(props: {
  readonly name: string;
  readonly editing: boolean;
  readonly onBackToLibrary: () => void;
}): ReactElement {
  return (
    <div className="paddon-form-head">
      <div>
        <strong>{props.name}</strong>
        {props.editing ? (
          <span className="paddon-editing-badge" data-testid="param-addon-editing-badge">
            Editing
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className="paddon-link-btn"
        data-testid="param-addon-back-library"
        onClick={props.onBackToLibrary}
      >
        ← Library
      </button>
    </div>
  );
}

export function ParamAddonForm(props: {
  readonly definition: ParametricObjectDefinition;
  readonly values: Readonly<Record<string, number | string | boolean>>;
  readonly editingInstanceId: string | null;
  readonly planPreview: ParametricPlanResult;
  readonly busy?: boolean | undefined;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
  readonly onApplyPreset: (presetValues: ParametricValues) => void;
  readonly onSaveCustomDefinition: (name: string) => void;
  readonly onBackToLibrary: () => void;
  readonly onGenerate: () => void;
}): ReactElement {
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState(`${props.definition.name} Custom`);

  return (
    <div className="paddon-body">
      <ParamAddonFormHeader
        name={props.definition.name}
        editing={Boolean(props.editingInstanceId)}
        onBackToLibrary={props.onBackToLibrary}
      />
      {props.definition.presets && props.definition.presets.length > 0 ? (
        <ParamAddonPresetsBar
          presets={props.definition.presets}
          onApplyPreset={props.onApplyPreset}
        />
      ) : null}
      <ParamAddonFieldsGrid
        fields={props.definition.fields}
        values={props.values}
        onChangeField={props.onChangeField}
      />
      <ParamAddonSummaryBox plan={props.planPreview} />
      {saveOpen ? (
        <ParamAddonSaveRow
          saveName={saveName}
          onChangeName={setSaveName}
          onConfirm={() => {
            props.onSaveCustomDefinition(saveName.trim());
            setSaveOpen(false);
          }}
        />
      ) : null}
      <div className="paddon-footer">
        <button
          type="button"
          className="paddon-btn"
          data-testid="param-addon-save-def"
          onClick={() => {
            setSaveName(`${props.definition.name} Custom`);
            setSaveOpen((prev) => !prev);
          }}
        >
          Save definition
        </button>
        <button
          type="button"
          className="paddon-btn paddon-btn--primary"
          data-testid="param-addon-generate"
          disabled={!props.planPreview.valid || Boolean(props.busy)}
          onClick={props.onGenerate}
        >
          {props.editingInstanceId ? 'Update & Regenerate' : 'Generate'}
        </button>
      </div>
    </div>
  );
}
