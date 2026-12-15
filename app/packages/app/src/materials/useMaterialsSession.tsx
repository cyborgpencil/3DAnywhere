import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  assignBodyMaterialCommand,
  clearBodyMaterialCommand,
  isFeatureEnabled,
  type BodyStyle,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { ModelSelectionRef, WorldSolidMesh } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { AppRuntime } from '../runtime';
import {
  getLoadedMaterialsFeature,
  loadMaterialsFeature,
  type MaterialsFeatureModule,
} from './materialsLoader';

export type MaterialsSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly selectedSolids: readonly ModelSelectionRef[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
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

/** Lazily loads Materials swatches panel and connects per-body material commands (`spb2-14`). */
export function useMaterialsSession(deps: MaterialsSessionDeps) {
  const [active, setActive] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [feature, setFeature] = useState<MaterialsFeatureModule | null>(() =>
    getLoadedMaterialsFeature(),
  );

  const ensureLoaded = useCallback(async () => {
    const mod = await loadMaterialsFeature();
    setFeature(mod);
    return mod;
  }, []);

  const enter = useCallback(async () => {
    if (!isFeatureEnabled('materialsMode')) return;
    setActive(true);
    setPanelOpen(true);
    await ensureLoaded();
  }, [ensureLoaded]);

  const exit = useCallback(() => {
    setActive(false);
  }, []);

  useEffect(
    () =>
      deps.runtime.modeHost.registerSlot({
        id: 'materials-session',
        modeId: 'materials',
        isActive: () => active,
        cancel: exit,
      }),
    [active, deps.runtime.modeHost, exit],
  );

  const target = useMemo(
    () => selectedBodyKeys(deps.doc, deps.solids, deps.selectedSolids),
    [deps.doc, deps.solids, deps.selectedSolids],
  );
  const activeStyle = target.keys[0] ? (deps.doc.bodyStyles?.[target.keys[0]] ?? null) : null;

  const railActions = useMemo<readonly LeftRailPartAction[]>(
    () => [
      {
        id: 'materials.assign',
        testId: 'rail-materials-assign',
        label: 'Assign',
        tooltipLabel: 'Assign material swatches to selected body',
        icon: 'boolean',
        disabledReason: '',
        enabled: true,
        active: panelOpen,
        onTap: () => {
          setPanelOpen((v) => !v);
        },
      },
    ],
    [panelOpen],
  );

  const panelChrome: ReactNode =
    active && panelOpen && feature && isFeatureEnabled('materialsMode') ? (
      <feature.MaterialsPanel
        selectedCount={target.keys.length}
        targetLabel={target.label}
        activeStyle={activeStyle}
        onAssignStyle={(style: BodyStyle) => {
          deps.runtime.store.dispatch(assignBodyMaterialCommand(target.keys, style));
          deps.showToast('Material applied');
        }}
        onClearStyle={() => {
          deps.runtime.store.dispatch(clearBodyMaterialCommand(target.keys));
          deps.showToast('Material cleared');
        }}
      />
    ) : null;

  return { active, enter, exit, railActions, panelChrome };
}

export type MaterialsSession = ReturnType<typeof useMaterialsSession>;

export function withMaterialsScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(screenProps: T, materials: MaterialsSession): T {
  if (!materials.active) return screenProps;
  return {
    ...screenProps,
    uiMode: 'materials',
    contextName: 'Materials',
    modeActions: materials.railActions,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen),
    viewChrome: (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="materials-workspace"
          panelLabel="Materials workspace"
          placement="workspace"
          modeLabel="materials"
          onResetPanel={() => {
            resetRegisteredMode('materials');
          }}
        >
          {materials.panelChrome}
        </PanelErrorBoundary>
      </>
    ),
  };
}
