import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  assignBodyMaterialCommand,
  clearBodyMaterialCommand,
  type BodyStyle,
  type FeatureHostContext,
  type ModelSelectionRef,
  type NodeId,
  type ProjectDocument,
  type WorldSolidMesh,
} from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import { MaterialsPanel } from './MaterialsPanel';

export type MaterialsFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly registerModeSlot?: boolean | undefined;
};

function selectedBodyKeys(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  selectedSolids: readonly ModelSelectionRef[],
): { readonly keys: readonly NodeId[]; readonly label: string } {
  const keys: NodeId[] = [];
  const names: string[] = [];
  for (const ref of selectedSolids) {
    const solid = solids.find((s) => s.handleId === ref.handleId);
    if (!solid || solid.preview || solid.ghost) continue;
    const key = solid.featureId ?? solid.bodyId ?? solid.handleId;
    if (!key || keys.includes(key)) continue;
    keys.push(key);
    const bodyNode = solid.bodyId ? doc.nodes[solid.bodyId] : undefined;
    names.push(bodyNode?.name ?? key);
  }
  if (keys.length === 0) {
    const first = solids.find((s) => !s.preview && !s.ghost);
    if (first) {
      const key = first.featureId ?? first.bodyId ?? first.handleId;
      const bodyNode = first.bodyId ? doc.nodes[first.bodyId] : undefined;
      return { keys: [key], label: bodyNode?.name ?? 'Body 1' };
    }
    return { keys: [], label: 'Select a body' };
  }
  return {
    keys,
    label: keys.length === 1 ? (names[0] ?? 'Body') : `${String(keys.length)} bodies`,
  };
}

export function buildMaterialsRailActions(
  panelOpen: boolean,
  onToggle: () => void,
): readonly LeftRailPartAction[] {
  return [
    {
      id: 'materials.assign',
      testId: 'rail-materials-assign',
      label: 'Assign',
      tooltipLabel: 'Assign material swatches to selected body',
      icon: 'boolean',
      disabledReason: '',
      enabled: true,
      active: panelOpen,
      onTap: onToggle,
    },
  ];
}

/** Feature-owned Materials session consuming `FeatureHostContext` (loaded lazily with the mode). */
export function useMaterialsSession(deps: MaterialsFeatureSessionDeps) {
  const [active, setActive] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const selectedSolids = deps.selectedSolids ?? deps.host.picking.getSelectedSolids();

  const enter = useCallback(() => {
    setActive(true);
    setPanelOpen(true);
  }, []);

  const exit = useCallback(() => {
    setActive(false);
  }, []);

  useEffect(() => {
    if (deps.registerModeSlot === false) return undefined;
    return deps.host.modeHost.registerSlot({
      id: 'materials-session',
      modeId: 'materials',
      isActive: () => active,
      cancel: exit,
    });
  }, [active, deps.host.modeHost, deps.registerModeSlot, exit]);

  const target = useMemo(
    () => selectedBodyKeys(deps.doc, deps.solids, selectedSolids),
    [deps.doc, deps.solids, selectedSolids],
  );
  const activeStyle = target.keys[0] ? (deps.doc.bodyStyles?.[target.keys[0]] ?? null) : null;

  const railActions = useMemo<readonly LeftRailPartAction[]>(
    () =>
      buildMaterialsRailActions(panelOpen, () => {
        setPanelOpen((v) => !v);
      }),
    [panelOpen],
  );

  const assignStyle = useCallback(
    (style: BodyStyle) => {
      deps.host.document.store.dispatch(assignBodyMaterialCommand(target.keys, style));
      deps.host.toast.show('Material applied');
    },
    [deps.host, target.keys],
  );

  const clearStyle = useCallback(() => {
    deps.host.document.store.dispatch(clearBodyMaterialCommand(target.keys));
    deps.host.toast.show('Material cleared');
  }, [deps.host, target.keys]);

  const panelChrome: ReactNode = panelOpen ? (
    <MaterialsPanel
      selectedCount={target.keys.length}
      targetLabel={target.label}
      activeStyle={activeStyle}
      onAssignStyle={assignStyle}
      onClearStyle={clearStyle}
    />
  ) : null;

  return { active, panelOpen, enter, exit, railActions, panelChrome };
}
