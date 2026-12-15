import { useEffect, useRef, useState } from 'react';
import type { NodeId, ParametricObjectDefinition, ParametricObjectInstance } from '@3da/core';
import {
  BOLT_DEFINITION,
  findParametricDefinitionById,
  resolveDefinitionValues,
} from './builtinDefinitions';

export type PanelTab = 'library' | 'configure' | 'project';

export type ResolvedAddonTarget = {
  readonly def: ParametricObjectDefinition;
  readonly values: Record<string, number | string | boolean>;
  readonly instanceId: NodeId | null;
  readonly tab: PanelTab;
};

/** Resolves initial definition, field values, edit instance id, and tab when opening the panel. */
export function resolveInitialAddonTarget(args: {
  readonly allDefinitions: readonly ParametricObjectDefinition[];
  readonly instances: readonly ParametricObjectInstance[];
  readonly initialDefinitionId?: string | null | undefined;
  readonly initialInstanceId?: NodeId | null | undefined;
}): ResolvedAddonTarget {
  const inst = args.initialInstanceId
    ? args.instances.find((item) => item.id === args.initialInstanceId)
    : undefined;
  if (inst) {
    const target =
      findParametricDefinitionById(args.allDefinitions, inst.definitionId) ?? BOLT_DEFINITION;
    return {
      def: target,
      values: resolveDefinitionValues(target, inst.values),
      instanceId: inst.id,
      tab: 'configure',
    };
  }
  const startDef = args.initialDefinitionId
    ? findParametricDefinitionById(args.allDefinitions, args.initialDefinitionId)
    : undefined;
  const def = startDef ?? BOLT_DEFINITION;
  return {
    def,
    values: resolveDefinitionValues(def),
    instanceId: null,
    tab: startDef ? 'configure' : 'library',
  };
}

/** Syncs open target only when the caller changes initial definition/instance id (never on unit/doc re-renders). */
export function useParamAddonTargetSync(args: {
  readonly allDefinitions: readonly ParametricObjectDefinition[];
  readonly instances: readonly ParametricObjectInstance[];
  readonly initialDefinitionId?: string | null | undefined;
  readonly initialInstanceId?: NodeId | null | undefined;
  readonly applyTarget: (target: ResolvedAddonTarget) => void;
}): void {
  const { allDefinitions, instances, initialDefinitionId, initialInstanceId, applyTarget } = args;
  const instancesRef = useRef(instances);
  instancesRef.current = instances;
  const applyRef = useRef(applyTarget);
  applyRef.current = applyTarget;
  const lastInitKeyRef = useRef(`${initialDefinitionId ?? ''}::${initialInstanceId ?? ''}`);

  useEffect(() => {
    const nextKey = `${initialDefinitionId ?? ''}::${initialInstanceId ?? ''}`;
    if (nextKey === lastInitKeyRef.current) return;
    lastInitKeyRef.current = nextKey;
    if (!initialDefinitionId && !initialInstanceId) return;
    applyRef.current(
      resolveInitialAddonTarget({
        allDefinitions,
        instances: instancesRef.current,
        initialDefinitionId,
        initialInstanceId,
      }),
    );
  }, [allDefinitions, initialDefinitionId, initialInstanceId]);
}

/** Owns tab, definition id, editing instance id, and field values with unit-safe target sync. */
export function useParamAddonTargetState(args: {
  readonly allDefinitions: readonly ParametricObjectDefinition[];
  readonly instances: readonly ParametricObjectInstance[];
  readonly initialDefinitionId?: string | null | undefined;
  readonly initialInstanceId?: NodeId | null | undefined;
}) {
  const initialTarget = resolveInitialAddonTarget(args);
  const [tab, setTab] = useState<PanelTab>(initialTarget.tab);
  const [selectedDefId, setSelectedDefId] = useState<string>(initialTarget.def.id);
  const [editingInstanceId, setEditingInstanceId] = useState<NodeId | null>(
    initialTarget.instanceId,
  );
  const [values, setValues] = useState<Record<string, number | string | boolean>>(
    () => initialTarget.values,
  );

  useParamAddonTargetSync({
    allDefinitions: args.allDefinitions,
    instances: args.instances,
    initialDefinitionId: args.initialDefinitionId,
    initialInstanceId: args.initialInstanceId,
    applyTarget: (next) => {
      setSelectedDefId(next.def.id);
      setValues(next.values);
      setEditingInstanceId(next.instanceId);
      setTab(next.tab);
    },
  });

  return {
    tab,
    setTab,
    selectedDefId,
    setSelectedDefId,
    editingInstanceId,
    setEditingInstanceId,
    values,
    setValues,
  };
}
