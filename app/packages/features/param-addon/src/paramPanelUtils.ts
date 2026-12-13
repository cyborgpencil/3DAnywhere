import { useEffect, useMemo, useRef } from 'react';
import type {
  ApplyParametricObjectInput,
  DisplayUnit,
  ParametricObjectDefinition,
} from '@3da/core';
import { resolveDefinitionValues } from './builtinDefinitions';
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

export function useDebouncedParamPreview(
  tab: 'library' | 'configure' | 'project',
  selectedDef: ParametricObjectDefinition,
  planPreview: ParametricPlanResult,
  componentId: string,
  displayUnit: DisplayUnit,
  onPreviewPlanChange?: (plan: ApplyParametricObjectInput | null) => void,
): void {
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
  const activePreviewPlan =
    tab === 'configure' ? planPreview.input : tab === 'library' ? libraryPlan : null;
  const previewCbRef = useRef(onPreviewPlanChange);
  previewCbRef.current = onPreviewPlanChange;

  useEffect(() => {
    const cb = previewCbRef.current;
    if (!cb) return undefined;
    const timer = setTimeout(() => {
      cb(activePreviewPlan);
    }, 60);
    return () => {
      clearTimeout(timer);
    };
  }, [activePreviewPlan]);

  useEffect(
    () => () => {
      previewCbRef.current?.(null);
    },
    [],
  );
}
