import { createElement, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ModelSelectionRef, ProjectDocument, WorldSolidMesh } from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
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

/** App wrapper hosting the lazily loaded feature-owned Materials mode session. */
export function useMaterialsSession(deps: MaterialsSessionDeps) {
  const [active, setActive] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [feature, setFeature] = useState<MaterialsFeatureModule | null>(() =>
    getLoadedMaterialsFeature(),
  );

  const host = useAppFeatureHost({
    runtime: deps.runtime,
    getSelectedSolids: () => deps.selectedSolids,
    showToast: deps.showToast,
  });

  useRegisterFeatureSession(deps.runtime.featureHostRegistry, {
    id: 'materials-session',
    featureId: 'materials',
    modeId: 'materials',
    lazy: true,
    isActive: () => active,
  });

  const ensureLoaded = useCallback(async () => {
    const mod = await loadMaterialsFeature();
    setFeature(mod);
    return mod;
  }, []);

  const enter = useCallback(async () => {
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

  const railActions = useMemo<readonly LeftRailPartAction[]>(() => {
    const toggle = (): void => {
      setPanelOpen((v) => !v);
    };
    return feature
      ? feature.buildMaterialsRailActions(panelOpen, toggle)
      : [
          {
            id: 'materials.assign',
            testId: 'rail-materials-assign',
            label: 'Assign',
            tooltipLabel: 'Assign material swatches to selected body',
            icon: 'boolean',
            disabledReason: '',
            enabled: true,
            active: panelOpen,
            onTap: toggle,
          },
        ];
  }, [feature, panelOpen]);

  const panelChrome: ReactNode =
    active && panelOpen && feature
      ? createElement(feature.MaterialsSessionHost, {
          host,
          doc: deps.doc,
          solids: deps.solids,
          selectedSolids: deps.selectedSolids,
          panelOpen,
        })
      : null;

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
