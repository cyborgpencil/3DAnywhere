import { useState, type ReactElement } from 'react';
import type { ParamFieldSpec, ParametricObjectDefinition, ParametricValues } from '@3da/core';
import type { ParametricPlanResult } from './buildParametricPlan';

function ParamAddonFieldsGrid(props: {
  readonly fields: readonly ParamFieldSpec[];
  readonly values: Readonly<Record<string, number | string | boolean>>;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
}): ReactElement {
  return (
    <div className="paddon-fields-grid">
      {props.fields.map((field) => {
        const val = props.values[field.key] ?? field.defaultValue;
        if (field.kind === 'choice') {
          return (
            <label key={field.key} className="paddon-field">
              <span>{field.label}</span>
              <select
                data-testid={`param-addon-field-${field.key}`}
                value={String(val)}
                onChange={(e) => {
                  props.onChangeField(field.key, e.target.value);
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
            <label key={field.key} className="paddon-field">
              <span>{field.label}</span>
              <input
                type="checkbox"
                data-testid={`param-addon-field-${field.key}`}
                checked={val === true}
                onChange={(e) => {
                  props.onChangeField(field.key, e.target.checked);
                }}
              />
            </label>
          );
        }
        return (
          <label key={field.key} className="paddon-field">
            <span>{field.label}</span>
            <input
              type="number"
              step={field.step ?? (field.kind === 'integer' ? 1 : 0.2)}
              min={field.min}
              max={field.max}
              data-testid={`param-addon-field-${field.key}`}
              value={String(val)}
              onChange={(e) => {
                const num = Number(e.target.value);
                if (Number.isFinite(num)) {
                  props.onChangeField(field.key, field.kind === 'integer' ? Math.round(num) : num);
                }
              }}
            />
          </label>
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
