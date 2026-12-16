import { useMemo, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import {
  isFeatureEnabled,
  type ApplyParametricObjectInput,
  type DisplayUnit,
  type NodeId,
  type ParametricObjectDefinition,
  type ParametricObjectInstance,
  type ParametricValues,
} from '@3da/core';
import { handleDialogContainerKeyDown, useDialogAutoFocus } from '@3da/ui';
import {
  BOLT_DEFINITION,
  BUILTIN_PARAMETRIC_DEFINITIONS,
  findParametricDefinitionById,
  resolveDefinitionValues,
} from './builtinDefinitions';
import { buildParametricPlan } from './buildParametricPlan';
import {
  deleteCustomDefinition,
  exportDefinitionJson,
  loadSavedDefinitions,
  parseDefinitionJson,
  saveCustomDefinition,
} from './definitionStorage';
import { LBracketGhostOverlay, type WorldToScreenProjector } from './LBracketGhostOverlay';
import { ParamAddonForm } from './ParamAddonForm';
import {
  ParamAddonLibraryView,
  ParamAddonProjectInstancesView,
  ParamAddonTabsBar,
} from './ParamAddonSavedList';
import {
  createCustomDefinitionFromValues,
  downloadTextFile,
  ghostPanelDataAttrs,
  useDebouncedParamPreview,
} from './paramPanelUtils';
import { SHEET_PRESETS } from './enclosure/enclosureData';
import type { SheetPresetId } from './enclosure/enclosureTypes';
import { isAnimatableBoxDefinition } from './ruggedBoxMotionRig';
import { useParamAddonTargetState } from './paramAddonTarget';
import type { ParametricGhostMeta } from './useParamAddonSession';
import './paramAddon.css';

export type ParamAddonPanelProps = {
  readonly componentId: NodeId;
  readonly instances: readonly ParametricObjectInstance[];
  readonly initialDefinitionId?: string | null | undefined;
  readonly initialInstanceId?: NodeId | null | undefined;
  readonly displayUnit?: DisplayUnit | undefined;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly projectWorldToScreen?: WorldToScreenProjector | undefined;
  readonly onChangeDisplayUnit?: ((unit: DisplayUnit) => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly animatingInstanceId?: NodeId | null | undefined;
  readonly onAnimateInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onAnimatePlan?:
    ((plan: ApplyParametricObjectInput, editingInstanceId: NodeId | null) => void) | undefined;
  readonly onApplyPlan: (plan: ApplyParametricObjectInput, isEdit: boolean) => void;
  readonly onPreviewPlanChange?: ((plan: ApplyParametricObjectInput | null) => void) | undefined;
  readonly ghostMeta?: ParametricGhostMeta | null | undefined;
  readonly onRemoveInstance: (instanceId: NodeId, deleteGeometry: boolean) => void;
  readonly onExportJson?: ((fileName: string, content: string) => void) | undefined;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
  readonly onClose: () => void;
};

function filterVisibleLibraryDefinitions(
  defs: readonly ParametricObjectDefinition[],
): readonly ParametricObjectDefinition[] {
  const hooksEnabled = isFeatureEnabled('paramHooks');
  const ruggedJarEnabled = isFeatureEnabled('paramRuggedJar');
  const tTrackEnabled = isFeatureEnabled('paramTTrack');
  return defs.filter((def) => {
    if (!hooksEnabled && def.generator === 'hook') return false;
    if (!tTrackEnabled && def.generator === 't-track') return false;
    if (
      !ruggedJarEnabled &&
      (def.generator === 'grip-cylinder' || def.generator === 'rugged-jar')
    ) {
      return false;
    }
    return true;
  });
}

function useParamAddonState(
  componentId: NodeId,
  instances: readonly ParametricObjectInstance[],
  initialDefinitionId?: string | null,
  initialInstanceId?: NodeId | null,
  displayUnit: DisplayUnit = 'mm',
) {
  const [savedDefs, setSavedDefs] = useState<readonly ParametricObjectDefinition[]>(() =>
    loadSavedDefinitions(),
  );
  const allDefinitions = useMemo(
    () => [...BUILTIN_PARAMETRIC_DEFINITIONS, ...savedDefs],
    [savedDefs],
  );
  const targetState = useParamAddonTargetState({
    allDefinitions,
    instances,
    initialDefinitionId,
    initialInstanceId,
  });
  const {
    tab,
    setTab,
    selectedDefId,
    setSelectedDefId,
    editingInstanceId,
    setEditingInstanceId,
    values,
    setValues,
  } = targetState;
  const [importError, setImportError] = useState<string | null>(null);
  const selectedDef =
    findParametricDefinitionById(allDefinitions, selectedDefId) ?? BOLT_DEFINITION;

  const openConfigure = (defId: string, overrideValues?: ParametricValues, instanceId?: NodeId) => {
    const target = findParametricDefinitionById(allDefinitions, defId) ?? BOLT_DEFINITION;
    setSelectedDefId(target.id);
    setValues(resolveDefinitionValues(target, overrideValues));
    setEditingInstanceId(instanceId ?? null);
    setTab('configure');
  };

  const effectiveValues = useMemo(
    () =>
      selectedDef.generator === 'parametric-enclosure' ? { ...values, units: displayUnit } : values,
    [displayUnit, selectedDef.generator, values],
  );

  const planPreview = useMemo(
    () =>
      buildParametricPlan(selectedDef, effectiveValues, {
        instanceId: editingInstanceId ?? undefined,
        componentId,
        displayUnit,
      }),
    [selectedDef, effectiveValues, editingInstanceId, componentId, displayUnit],
  );

  const saveAsCustom = (name: string) => {
    const customDef = createCustomDefinitionFromValues(selectedDef, name, effectiveValues);
    setSavedDefs(saveCustomDefinition(customDef));
    setSelectedDefId(customDef.id);
  };

  return {
    savedDefs,
    setSavedDefs,
    allDefinitions,
    visibleLibraryDefinitions: filterVisibleLibraryDefinitions(allDefinitions),
    tab,
    setTab,
    selectedDef,
    selectedDefId,
    setSelectedDefId,
    editingInstanceId,
    setEditingInstanceId,
    importError,
    setImportError,
    values: effectiveValues,
    setValues,
    openConfigure,
    planPreview,
    saveAsCustom,
  };
}

function applyConfiguredFieldChange(
  s: ReturnType<typeof useParamAddonState>,
  key: string,
  val: number | string | boolean,
  onChangeDisplayUnit?: (unit: DisplayUnit) => void,
): void {
  if (
    s.selectedDef.generator === 'parametric-enclosure' &&
    key === 'units' &&
    (val === 'mm' || val === 'in')
  ) {
    onChangeDisplayUnit?.(val);
  }
  s.setValues((prev) => {
    if (
      s.selectedDef.generator === 'parametric-enclosure' &&
      key === 'sheetPreset' &&
      typeof val === 'string' &&
      val !== 'custom' &&
      val in SHEET_PRESETS
    ) {
      const preset = SHEET_PRESETS[val as SheetPresetId];
      return { ...prev, [key]: val, t: preset.actualMm };
    }
    return { ...prev, [key]: val };
  });
}

function ParamAddonConfigureView(props: {
  readonly s: ReturnType<typeof useParamAddonState>;
  readonly instances: readonly ParametricObjectInstance[];
  readonly displayUnit: DisplayUnit;
  readonly hasActiveGhost?: boolean | undefined;
  readonly onChangeDisplayUnit?: ((unit: DisplayUnit) => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly animatingInstanceId?: NodeId | null | undefined;
  readonly onAnimateInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onAnimatePlan?:
    ((plan: ApplyParametricObjectInput, editingInstanceId: NodeId | null) => void) | undefined;
  readonly onApplyPlan: (plan: ApplyParametricObjectInput, isEdit: boolean) => void;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
}): ReactElement {
  const { s } = props;
  const editingInst = s.editingInstanceId
    ? props.instances.find((inst) => inst.id === s.editingInstanceId)
    : undefined;
  const canAnimate =
    isAnimatableBoxDefinition(s.selectedDef.id) &&
    (Boolean(props.onAnimateInstance) || Boolean(props.onAnimatePlan));
  return (
    <ParamAddonForm
      definition={s.selectedDef}
      values={s.values}
      displayUnit={props.displayUnit}
      editingInstanceId={s.editingInstanceId}
      planPreview={s.planPreview}
      hasActiveGhost={props.hasActiveGhost}
      busy={props.busy}
      canAnimate={canAnimate}
      animating={Boolean(editingInst && props.animatingInstanceId === editingInst.id)}
      onAnimate={
        canAnimate
          ? () => {
              if (editingInst && props.onAnimateInstance) {
                props.onAnimateInstance(editingInst);
                return;
              }
              if (s.planPreview.input && props.onAnimatePlan) {
                props.onAnimatePlan(s.planPreview.input, s.editingInstanceId);
                if (!s.editingInstanceId) s.setEditingInstanceId(s.planPreview.input.instanceId);
              }
            }
          : undefined
      }
      onChangeField={(k, v) => {
        applyConfiguredFieldChange(s, k, v, props.onChangeDisplayUnit);
      }}
      onBatchChangeFields={(patch) => {
        s.setValues((prev) => ({ ...prev, ...patch }));
      }}
      onApplyPreset={(presetVals) => {
        s.setValues(resolveDefinitionValues(s.selectedDef, presetVals));
      }}
      onSaveCustomDefinition={s.saveAsCustom}
      onExportCsv={props.onExportCsv}
      onBackToLibrary={() => {
        s.setEditingInstanceId(null);
        s.setTab('library');
      }}
      onGenerate={() => {
        if (s.planPreview.input)
          props.onApplyPlan(s.planPreview.input, Boolean(s.editingInstanceId));
      }}
    />
  );
}

function handleImportCustomJson(s: ReturnType<typeof useParamAddonState>, txt: string): void {
  try {
    const parsed = parseDefinitionJson(txt);
    s.setSavedDefs(saveCustomDefinition(parsed));
    s.setSelectedDefId(parsed.id);
    s.setImportError(null);
  } catch (err) {
    s.setImportError(err instanceof Error ? err.message : 'Failed to import JSON.');
  }
}

function ParamAddonBody(props: {
  readonly s: ReturnType<typeof useParamAddonState>;
  readonly instances: readonly ParametricObjectInstance[];
  readonly displayUnit: DisplayUnit;
  readonly hasActiveGhost?: boolean | undefined;
  readonly onPreviewInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onChangeDisplayUnit?: ((unit: DisplayUnit) => void) | undefined;
  readonly busy?: boolean | undefined;
  readonly animatingInstanceId?: NodeId | null | undefined;
  readonly onAnimateInstance?: ((instance: ParametricObjectInstance) => void) | undefined;
  readonly onAnimatePlan?:
    ((plan: ApplyParametricObjectInput, editingInstanceId: NodeId | null) => void) | undefined;
  readonly onApplyPlan: (plan: ApplyParametricObjectInput, isEdit: boolean) => void;
  readonly onRemoveInstance: (instanceId: NodeId, deleteGeometry: boolean) => void;
  readonly onExportJson?: ((fileName: string, content: string) => void) | undefined;
  readonly onExportCsv?: ((fileName: string, csvText: string) => void) | undefined;
}): ReactElement {
  const { s } = props;
  if (s.tab === 'project') {
    return (
      <ParamAddonProjectInstancesView
        instances={props.instances}
        animatingInstanceId={props.animatingInstanceId}
        canAnimateInstance={(inst) =>
          Boolean(props.onAnimateInstance) && isAnimatableBoxDefinition(inst.definitionId)
        }
        onAnimateInstance={props.onAnimateInstance}
        onPreviewInstance={props.onPreviewInstance}
        onEditInstance={(inst) => {
          s.openConfigure(inst.definitionId, inst.values, inst.id);
        }}
        onRemoveInstance={props.onRemoveInstance}
      />
    );
  }
  if (s.tab === 'configure') {
    return (
      <ParamAddonConfigureView
        s={s}
        instances={props.instances}
        displayUnit={props.displayUnit}
        hasActiveGhost={props.hasActiveGhost}
        onChangeDisplayUnit={props.onChangeDisplayUnit}
        busy={props.busy}
        animatingInstanceId={props.animatingInstanceId}
        onAnimateInstance={props.onAnimateInstance}
        onAnimatePlan={props.onAnimatePlan}
        onApplyPlan={props.onApplyPlan}
        onExportCsv={props.onExportCsv}
      />
    );
  }
  return (
    <ParamAddonLibraryView
      definitions={s.visibleLibraryDefinitions}
      selectedDefId={s.selectedDef.id}
      importError={s.importError}
      onSelectDef={(id) => {
        s.setSelectedDefId(id);
        s.setImportError(null);
      }}
      onConfigure={(id) => {
        s.openConfigure(id);
      }}
      onExportDef={(def) => {
        const json = exportDefinitionJson(def);
        if (props.onExportJson) props.onExportJson(`${def.id}.json`, json);
        else downloadTextFile(`${def.id}.json`, json);
      }}
      onDeleteDef={(id) => {
        s.setSavedDefs(deleteCustomDefinition(id));
        if (s.selectedDefId === id) s.setSelectedDefId(BOLT_DEFINITION.id);
      }}
      onImportJson={(txt) => {
        handleImportCustomJson(s, txt);
      }}
    />
  );
}

function renderLBracketGhostOverlay(args: {
  readonly s: ReturnType<typeof useParamAddonState>;
  readonly displayUnit: DisplayUnit;
  readonly lastValidValues: ParametricValues | null;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly projectWorldToScreen?: WorldToScreenProjector | undefined;
}): ReactElement | null {
  const { s, displayUnit, lastValidValues, viewport, projectWorldToScreen } = args;
  if (!viewport || !projectWorldToScreen || s.selectedDef.generator !== 'l-bracket') return null;
  if (s.tab === 'project') return null;
  const overlayValues =
    s.tab === 'library'
      ? resolveDefinitionValues(s.selectedDef)
      : s.planPreview.valid
        ? s.values
        : lastValidValues;
  if (!overlayValues) return null;
  return (
    <LBracketGhostOverlay
      values={overlayValues}
      displayUnit={displayUnit}
      viewport={viewport}
      projectWorldToScreen={projectWorldToScreen}
    />
  );
}

function handleParamAddonKeyDown(
  e: KeyboardEvent<HTMLDivElement>,
  s: ReturnType<typeof useParamAddonState>,
  props: ParamAddonPanelProps,
): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    props.onClose();
    return;
  }
  handleDialogContainerKeyDown(
    e,
    s.tab !== 'configure' || !s.planPreview.valid || Boolean(props.busy),
    () => {
      if (s.tab === 'configure' && s.planPreview.input) {
        props.onApplyPlan(s.planPreview.input, Boolean(s.editingInstanceId));
      }
    },
  );
}

function useLiveParamAddonPanelModel(props: ParamAddonPanelProps, displayUnit: DisplayUnit) {
  const [hoveredProjectInstanceId, setHoveredProjectInstanceId] = useState<NodeId | null>(null);
  const lastValidLBracketRef = useRef<ParametricValues | null>(null);
  const s = useParamAddonState(
    props.componentId,
    props.instances,
    props.initialDefinitionId,
    props.initialInstanceId,
    displayUnit,
  );
  if (s.selectedDef.generator === 'l-bracket' && s.planPreview.valid) {
    lastValidLBracketRef.current = s.values;
  }
  useDebouncedParamPreview({
    tab: s.tab,
    selectedDef: s.selectedDef,
    planPreview: s.planPreview,
    instances: props.instances,
    allDefinitions: s.allDefinitions,
    activeProjectInstanceId: hoveredProjectInstanceId,
    componentId: props.componentId,
    displayUnit,
    onPreviewPlanChange: props.onPreviewPlanChange,
  });
  const overlay = renderLBracketGhostOverlay({
    s,
    displayUnit,
    lastValidValues: lastValidLBracketRef.current,
    viewport: props.viewport,
    projectWorldToScreen: props.projectWorldToScreen,
  });
  const ghostAttrs = ghostPanelDataAttrs(
    props.ghostMeta,
    s.tab === 'configure' && !s.planPreview.valid,
  );
  return { s, overlay, ghostAttrs, setHoveredProjectInstanceId };
}

/** Main Parametric Objects Addon dialog (`Library` -> `Configure` -> `In Project`). */
export function ParamAddonPanel(props: ParamAddonPanelProps): ReactElement {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogAutoFocus(panelRef);
  const displayUnit = props.displayUnit ?? 'mm';
  const { s, overlay, ghostAttrs, setHoveredProjectInstanceId } = useLiveParamAddonPanelModel(
    props,
    displayUnit,
  );

  return (
    <>
      {overlay}
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-label="Parametric objects"
        data-testid="param-addon-panel"
        {...ghostAttrs}
        className="paddon-panel"
        onKeyDown={(e) => {
          handleParamAddonKeyDown(e, s, props);
        }}
      >
        <div className="paddon-header">
          <h3>Parametric Objects</h3>
          <button
            type="button"
            className="paddon-close-btn"
            data-testid="param-addon-close"
            aria-label="Close parametric objects"
            onClick={props.onClose}
          >
            Close
          </button>
        </div>
        {s.tab !== 'configure' ? (
          <ParamAddonTabsBar
            tab={s.tab}
            libraryCount={s.visibleLibraryDefinitions.length}
            instanceCount={props.instances.length}
            onSelectTab={(t) => {
              s.setTab(t);
            }}
          />
        ) : null}
        <ParamAddonBody
          s={s}
          instances={props.instances}
          displayUnit={displayUnit}
          hasActiveGhost={Boolean(props.ghostMeta)}
          onPreviewInstance={(inst) => {
            setHoveredProjectInstanceId(inst.id);
          }}
          onChangeDisplayUnit={props.onChangeDisplayUnit}
          busy={props.busy}
          animatingInstanceId={props.animatingInstanceId}
          onAnimateInstance={props.onAnimateInstance}
          onAnimatePlan={props.onAnimatePlan}
          onApplyPlan={props.onApplyPlan}
          onRemoveInstance={props.onRemoveInstance}
          onExportJson={props.onExportJson}
          onExportCsv={props.onExportCsv}
        />
      </div>
    </>
  );
}
