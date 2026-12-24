import { useEffect, useMemo, useRef } from 'react';
import {
  isFeatureEnabled,
  type ApplyParametricObjectInput,
  type DisplayUnit,
  type NodeId,
  type ParametricObjectDefinition,
  type ParametricObjectInstance,
} from '@3da/core';
import { findParametricDefinitionById, resolveDefinitionValues } from './builtinDefinitions';
import { buildParametricPlan, type ParametricPlanResult } from './buildParametricPlan';

export function downloadTextFile(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function createCustomDefinitionFromValues(
  baseDef: ParametricObjectDefinition,
  name: string,
  values: Readonly<Record<string, number | string | boolean>>,
): ParametricObjectDefinition {
  const customId = `custom-${baseDef.id}-${String(Date.now())}`;
  return {
    ...baseDef,
    id: customId,
    name,
    category: 'Custom',
    builtin: false,
    fields: baseDef.fields.map((f) => ({
      ...f,
      defaultValue: values[f.key] ?? f.defaultValue,
    })),
  };
}

/** Debounce for the live 3D ghost preview while a parameter is being edited (warnings update at once). */
export const PARAM_PREVIEW_DEBOUNCE_MS = 100;

export function useDebouncedParamPreview(args: {
  readonly tab: 'library' | 'configure' | 'project';
  readonly selectedDef: ParametricObjectDefinition;
  readonly planPreview: ParametricPlanResult;
  readonly instances: readonly ParametricObjectInstance[];
  readonly allDefinitions: readonly ParametricObjectDefinition[];
  readonly activeProjectInstanceId: NodeId | null;
  readonly componentId: string;
  readonly displayUnit: DisplayUnit;
  readonly onPreviewPlanChange?: ((plan: ApplyParametricObjectInput | null) => void) | undefined;
}): void {
  const {
    tab,
    selectedDef,
    planPreview,
    instances,
    allDefinitions,
    activeProjectInstanceId,
    componentId,
    displayUnit,
    onPreviewPlanChange,
  } = args;

  const libraryPlan = useMemo(
    () =>
      tab === 'library'
        ? buildParametricPlan(selectedDef, resolveDefinitionValues(selectedDef), {
            componentId,
            displayUnit,
          }).input
        : null,
    [componentId, displayUnit, selectedDef, tab],
  );

  const projectPlan = useMemo(() => {
    if (tab !== 'project' || instances.length === 0) return null;
    const inst =
      (activeProjectInstanceId
        ? instances.find((item) => item.id === activeProjectInstanceId)
        : undefined) ?? instances[0];
    if (!inst) return null;
    const def = findParametricDefinitionById(allDefinitions, inst.definitionId);
    if (!def) return null;
    return buildParametricPlan(def, resolveDefinitionValues(def, inst.values), {
      instanceId: inst.id,
      componentId: inst.componentId || componentId,
      displayUnit,
    }).input;
  }, [activeProjectInstanceId, allDefinitions, componentId, displayUnit, instances, tab]);

  const previewCbRef = useRef(onPreviewPlanChange);
  previewCbRef.current = onPreviewPlanChange;

  const isInvalidConfigure = tab === 'configure' && planPreview.input === null;
  const targetPlan =
    tab === 'configure' ? planPreview.input : tab === 'library' ? libraryPlan : projectPlan;

  useEffect(() => {
    const cb = previewCbRef.current;
    if (!cb || isInvalidConfigure) return undefined;
    const timer = setTimeout(() => {
      cb(targetPlan);
    }, PARAM_PREVIEW_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isInvalidConfigure, targetPlan]);

  useEffect(
    () => () => {
      previewCbRef.current?.(null);
    },
    [],
  );
}

/** Resolves stable ghost status data attributes for telemetry & interactive verification. */
export function ghostPanelDataAttrs(
  ghostMeta:
    | {
        readonly revision: number;
        readonly fingerprint: string;
        readonly addTriangles: number;
        readonly cutTriangles: number;
      }
    | null
    | undefined,
  stale: boolean,
): Readonly<Record<string, string>> {
  return {
    'data-ghost-revision': ghostMeta ? String(ghostMeta.revision) : '0',
    'data-ghost-fingerprint': ghostMeta?.fingerprint ?? '',
    'data-ghost-add-tris': ghostMeta ? String(ghostMeta.addTriangles) : '0',
    'data-ghost-cut-tris': ghostMeta ? String(ghostMeta.cutTriangles) : '0',
    'data-ghost-stale': stale && Boolean(ghostMeta) ? 'true' : 'false',
  };
}

/** Filters built-in library cards according to runtime feature flags. */
export function filterVisibleLibraryDefinitions(
  defs: readonly ParametricObjectDefinition[],
): readonly ParametricObjectDefinition[] {
  const hooks = isFeatureEnabled('paramHooks');
  const jar = isFeatureEnabled('paramRuggedJar');
  const track = isFeatureEnabled('paramTTrack');
  const bearings = isFeatureEnabled('paramBearingsGears');
  return defs.filter(
    (d) =>
      (hooks || d.generator !== 'hook') &&
      (track || (d.generator !== 't-track' && d.generator !== 't-track-insert')) &&
      (jar || (d.generator !== 'grip-cylinder' && d.generator !== 'rugged-jar')) &&
      (bearings || (d.generator !== 'bearing' && d.generator !== 'gear')),
  );
}
