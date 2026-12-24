import { useState, type ReactElement } from 'react';
import {
  isFeatureEnabled,
  type DisplayUnit,
  type ParametricObjectDefinition,
  type ParametricValues,
} from '@3da/core';
import { OptionHelpPopover, useLongPressHelp, type OptionHelpEntry } from '@3da/ui';
import type { ParametricPlanResult } from './buildParametricPlan';
import { EnclosureOutputsPanel } from './enclosure/EnclosureOutputsPanel';
import { GripTilePreview } from './GripTilePreview';
import { ParamAddonFieldsGrid, type ParamSectionAction } from './ParamAddonFields';
import { copyLegAToLegBValues } from './lBracketDefinition';
import { computeAutoFitLegValues } from './lBracketHoles';
import { resolveParamFieldHelp, resolveParamPresetTooltip } from './paramFieldHelp';
import { formatParamFieldLabel } from './paramUnits';

function ParamAddonSummaryBox(props: { readonly plan: ParametricPlanResult }): ReactElement {
  if (props.plan.errors.length > 0) {
    return (
      <div className="paddon-error" role="status" data-testid="param-addon-validation-error">
        {props.plan.errors.map((err, i) => (
          <div key={i}>{err}</div>
        ))}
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
  readonly definitionId: string;
  readonly displayUnit: DisplayUnit;
  readonly presets: NonNullable<ParametricObjectDefinition['presets']>;
  readonly onApplyPreset: (presetValues: ParametricValues) => void;
}): ReactElement | null {
  const visiblePresets = props.presets.filter(
    (p) => !p.featureFlag || isFeatureEnabled(p.featureFlag),
  );
  if (visiblePresets.length === 0) return null;
  return (
    <div className="paddon-presets" role="group" aria-label="Presets">
      {visiblePresets.map((preset) => {
        const tooltip = resolveParamPresetTooltip(props.definitionId, preset, props.displayUnit);
        return (
          <button
            key={preset.id}
            type="button"
            className="paddon-preset-chip"
            title={tooltip}
            data-tooltip={tooltip}
            data-testid={`param-addon-preset-${preset.id}`}
            onClick={() => {
              props.onApplyPreset(preset.values);
            }}
          >
            {preset.label}
          </button>
        );
      })}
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
  readonly hasGhost?: boolean | undefined;
  readonly onBackToLibrary: () => void;
}): ReactElement {
  return (
    <div className="paddon-form-head">
      <div className="paddon-form-title">
        <strong>{props.name}</strong>
        {props.editing ? (
          <span className="paddon-editing-badge" data-testid="param-addon-editing-badge">
            Editing
          </span>
        ) : null}
        {props.hasGhost ? (
          <span className="paddon-ghost-badge" data-testid="param-addon-ghost-badge">
            Live ghost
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

function ParamAddonFormFooter(props: {
  readonly defName: string;
  readonly editing: boolean;
  readonly valid: boolean;
  readonly busy?: boolean | undefined;
  readonly canAnimate?: boolean | undefined;
  readonly animating?: boolean | undefined;
  readonly onAnimate?: (() => void) | undefined;
  readonly onOpenSave: (defaultName: string) => void;
  readonly onGenerate: () => void;
}): ReactElement {
  return (
    <div className="paddon-footer">
      <button
        type="button"
        className="paddon-btn"
        data-testid="param-addon-save-def"
        onClick={() => {
          props.onOpenSave(`${props.defName} Custom`);
        }}
      >
        Save definition
      </button>
      {props.canAnimate && props.onAnimate ? (
        <button
          type="button"
          className="paddon-btn paddon-btn--animate"
          data-testid="param-addon-animate"
          disabled={(!props.editing && !props.valid) || Boolean(props.busy)}
          onClick={props.onAnimate}
        >
          {props.animating ? 'Animating…' : 'Animate'}
        </button>
      ) : null}
      <button
        type="button"
        className="paddon-btn paddon-btn--primary"
        data-testid="param-addon-generate"
        disabled={!props.valid || Boolean(props.busy)}
        onClick={props.onGenerate}
      >
        {props.editing ? 'Update & Regenerate' : 'Generate'}
      </button>
    </div>
  );
}

function ParamAddonPreviewSection(props: {
  readonly planPreview: ParametricPlanResult;
  readonly displayUnit: DisplayUnit;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
}): ReactElement {
  if (!props.planPreview.enclosure) {
    return <ParamAddonSummaryBox plan={props.planPreview} />;
  }
  return (
    <>
      {props.planPreview.errors.length > 0 ? (
        <div className="paddon-error" role="status" data-testid="param-addon-validation-error">
          {props.planPreview.errors[0]}
        </div>
      ) : null}
      <EnclosureOutputsPanel
        evaluation={props.planPreview.enclosure}
        displayUnit={props.displayUnit}
        onExportCsv={props.onExportCsv}
      />
    </>
  );
}

function resolveFormHelpEntry(
  definition: ParametricObjectDefinition,
  helpActiveKey: string | null,
  displayUnit: DisplayUnit,
): OptionHelpEntry | null {
  if (!helpActiveKey) return null;
  const activeField = definition.fields.find((f) => f.key === helpActiveKey);
  if (!activeField) return null;
  return {
    key: activeField.key,
    title: formatParamFieldLabel(activeField, displayUnit),
    text: resolveParamFieldHelp(activeField, displayUnit),
  };
}

function ParamAddonFormActionsFooter({
  defName,
  editing,
  planPreview,
  busy,
  canAnimate,
  animating,
  onAnimate,
  saveOpen,
  saveName,
  setSaveName,
  setSaveOpen,
  onSaveCustomDefinition,
  onGenerate,
}: {
  readonly defName: string;
  readonly editing: boolean;
  readonly planPreview: ParametricPlanResult;
  readonly busy?: boolean | undefined;
  readonly canAnimate?: boolean | undefined;
  readonly animating?: boolean | undefined;
  readonly onAnimate?: (() => void) | undefined;
  readonly saveOpen: boolean;
  readonly saveName: string;
  readonly setSaveName: (name: string) => void;
  readonly setSaveOpen: (fn: (prev: boolean) => boolean) => void;
  readonly onSaveCustomDefinition: (name: string) => void;
  readonly onGenerate: () => void;
}): ReactElement {
  return (
    <>
      {saveOpen ? (
        <ParamAddonSaveRow
          saveName={saveName}
          onChangeName={setSaveName}
          onConfirm={() => {
            onSaveCustomDefinition(saveName.trim());
            setSaveOpen(() => false);
          }}
        />
      ) : null}
      <ParamAddonFormFooter
        defName={defName}
        editing={editing}
        valid={planPreview.valid}
        busy={busy}
        canAnimate={canAnimate}
        animating={animating}
        onAnimate={onAnimate}
        onOpenSave={(defaultName) => {
          setSaveName(defaultName);
          setSaveOpen((prev) => !prev);
        }}
        onGenerate={onGenerate}
      />
    </>
  );
}

function resolveFormSectionActions(
  definition: ParametricObjectDefinition,
  values: ParametricValues,
  onBatchChangeFields?: (patch: ParametricValues) => void,
): Readonly<Record<string, readonly ParamSectionAction[] | ParamSectionAction>> | undefined {
  if (definition.generator !== 'l-bracket' || !onBatchChangeFields) return undefined;
  return {
    'Leg A (X Axis)': [
      {
        label: 'Auto-fit',
        testId: 'param-addon-autofit-leg-a',
        tooltip: 'Space requested Leg A holes evenly across clear span',
        onClick: () => {
          onBatchChangeFields(computeAutoFitLegValues(values, 'A'));
        },
      },
    ],
    'Leg B (Y Axis)': [
      {
        label: 'Auto-fit',
        testId: 'param-addon-autofit-leg-b',
        tooltip: 'Space requested Leg B holes evenly across clear span',
        onClick: () => {
          onBatchChangeFields(computeAutoFitLegValues(values, 'B'));
        },
      },
      {
        label: 'Match Leg A',
        testId: 'param-addon-match-leg-a',
        tooltip: 'Copy Leg A length and hole settings to Leg B',
        onClick: () => {
          onBatchChangeFields(copyLegAToLegBValues(values));
        },
      },
    ],
  };
}

export type ParamAddonFormProps = {
  readonly definition: ParametricObjectDefinition;
  readonly values: Readonly<Record<string, number | string | boolean>>;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly editingInstanceId: string | null;
  readonly planPreview: ParametricPlanResult;
  readonly hasActiveGhost?: boolean | undefined;
  readonly showCallouts?: boolean | undefined;
  readonly onToggleShowCallouts?: ((show: boolean) => void) | undefined;
  readonly onActiveFieldKeyChange?: ((key: string | null) => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly canAnimate?: boolean | undefined;
  readonly animating?: boolean | undefined;
  readonly onAnimate?: (() => void) | undefined;
  readonly onChangeField: (key: string, value: number | string | boolean) => void;
  readonly onBatchChangeFields?: ((patch: ParametricValues) => void) | undefined;
  readonly onApplyPreset: (presetValues: ParametricValues) => void;
  readonly onSaveCustomDefinition: (name: string) => void;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
  readonly onBackToLibrary: () => void;
  readonly onGenerate: () => void;
};

const CALLOUT_TOGGLE_TIP =
  'Show dimension and anatomy callouts on the live ghost preview while editing. Callouts are never left on the generated solid.';

function HookShowCalloutsToggle(props: {
  readonly checked: boolean;
  readonly onToggle: (show: boolean) => void;
}): ReactElement {
  return (
    <label
      className="hook-callout-toggle"
      data-testid="hook-show-callouts-row"
      title={CALLOUT_TOGGLE_TIP}
      data-tooltip={CALLOUT_TOGGLE_TIP}
    >
      <input
        type="checkbox"
        data-testid="hook-show-callouts"
        checked={props.checked}
        onChange={(e) => {
          props.onToggle(e.target.checked);
        }}
      />
      <span>Show callouts (ghost only)</span>
    </label>
  );
}

function useFormHelpState(onActiveFieldKeyChange?: (key: string | null) => void) {
  const [helpActiveKey, setHelpActiveKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  /** Help wins, then the hovered field, then the focused field so an edited field stays highlighted. */
  const emit = (h: string | null, v: string | null, f: string | null = focusedKey) => {
    onActiveFieldKeyChange?.(h ?? v ?? f);
  };
  const { bindLongPress } = useLongPressHelp((entry) => {
    setHelpActiveKey(entry.key);
    emit(entry.key, hoveredKey);
  });
  return {
    helpActiveKey,
    bindLongPress,
    dismissHelp: () => {
      setHelpActiveKey(null);
      emit(null, hoveredKey);
    },
    toggleHelp: (key: string) => {
      const next = helpActiveKey === key ? null : key;
      setHelpActiveKey(next);
      emit(next, hoveredKey);
    },
    setHover: (key: string | null) => {
      setHoveredKey(key);
      emit(helpActiveKey, key);
    },
    setFocus: (key: string | null) => {
      setFocusedKey(key);
      emit(helpActiveKey, hoveredKey, key);
    },
  };
}

export function ParamAddonForm(props: ParamAddonFormProps): ReactElement {
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState(`${props.definition.name} Custom`);
  const displayUnit = props.displayUnit ?? 'mm';
  const help = useFormHelpState(props.onActiveFieldKeyChange);
  const sectionActions = resolveFormSectionActions(
    props.definition,
    props.values,
    props.onBatchChangeFields,
  );
  const hasGripPattern = props.definition.fields.some((f) => f.key === 'gripPattern');
  return (
    <div className="paddon-body">
      <ParamAddonFormHeader
        name={props.definition.name}
        editing={Boolean(props.editingInstanceId)}
        hasGhost={props.planPreview.valid || Boolean(props.hasActiveGhost)}
        onBackToLibrary={props.onBackToLibrary}
      />
      <OptionHelpPopover
        entry={resolveFormHelpEntry(props.definition, help.helpActiveKey, displayUnit)}
        onDismiss={help.dismissHelp}
      />
      {props.definition.presets && props.definition.presets.length > 0 ? (
        <ParamAddonPresetsBar
          definitionId={props.definition.id}
          displayUnit={displayUnit}
          presets={props.definition.presets}
          onApplyPreset={props.onApplyPreset}
        />
      ) : null}
      {(props.definition.generator === 'hook' ||
        props.definition.generator === 'vevor-hose-adapter-6in') &&
      props.onToggleShowCallouts ? (
        <HookShowCalloutsToggle
          checked={Boolean(props.showCallouts)}
          onToggle={props.onToggleShowCallouts}
        />
      ) : null}
      <ParamAddonFieldsGrid
        fields={props.definition.fields}
        values={props.values}
        displayUnit={displayUnit}
        helpActiveKey={help.helpActiveKey}
        sectionActions={sectionActions}
        onToggleHelpKey={help.toggleHelp}
        onFieldHighlightChange={help.setHover}
        onFieldFocusChange={help.setFocus}
        bindLongPress={help.bindLongPress}
        onChangeField={props.onChangeField}
      />
      {hasGripPattern ? <GripTilePreview values={props.values} displayUnit={displayUnit} /> : null}
      <ParamAddonPreviewSection
        planPreview={props.planPreview}
        displayUnit={displayUnit}
        onExportCsv={props.onExportCsv}
      />
      <ParamAddonFormActionsFooter
        defName={props.definition.name}
        editing={Boolean(props.editingInstanceId)}
        planPreview={props.planPreview}
        busy={props.busy}
        canAnimate={props.canAnimate}
        animating={props.animating}
        onAnimate={props.onAnimate}
        saveOpen={saveOpen}
        saveName={saveName}
        setSaveName={setSaveName}
        setSaveOpen={setSaveOpen}
        onSaveCustomDefinition={props.onSaveCustomDefinition}
        onGenerate={props.onGenerate}
      />
    </div>
  );
}
