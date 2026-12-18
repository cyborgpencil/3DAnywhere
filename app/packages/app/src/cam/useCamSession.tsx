import { useCallback, useMemo, type ReactNode } from 'react';
import {
  setCamSetupCommand,
  type CamStockSetup,
  type ModelSelectionRef,
  type ProjectDocument,
} from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import {
  useCamSession as useFeatureCamSession,
  type CamFeatureSessionBridge,
  type CamRunnerStateSlice,
} from '../../../features/cam-mode/src/useCamSession';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { requireLoadedFeature } from '../featureHost/createAppFeatureHost';
import { useAppFeatureHost, useRegisterFeatureSession } from '../featureHost/useAppFeatureHost';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import { LazyCamChrome } from './LazyCamChrome';
import { getLoadedCamFeature, loadCamFeature } from './camLoader';
import {
  useCamDrafts,
  useCamOpManagementHandlers,
  useCamRunHandlers,
  useCamSaveHandlers,
} from './camSessionHelpers';
import { useCamV3Handlers } from './camV3Runners';
import { useCamLaserHandlers } from './camLaserRunners';
import { useCamFlowlineState } from './useCamFlowlineState';

export type CamSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useCamRunnerState(deps: CamSessionDeps): {
  readonly state: CamRunnerStateSlice;
  readonly setFeature: ReturnType<typeof useCamDrafts>['setFeature'];
} {
  const d = useCamDrafts();
  const opsDeps = { ...deps, ...d };
  const saves = useCamSaveHandlers(opsDeps);
  const opMgmt = useCamOpManagementHandlers(opsDeps, saves.ensureLoaded, saves.openPanel);
  const runs = useCamRunHandlers(opsDeps, saves.ensureLoaded);
  const v3 = useCamV3Handlers(opsDeps, saves.ensureLoaded);
  const laser = useCamLaserHandlers({
    runtime: deps.runtime,
    feature: d.feature,
    meshes: deps.meshes,
    ensureLoaded: saves.ensureLoaded,
    setBusy: d.setBusy,
    setResult: d.setResult,
    setNcText: d.setNcText,
    showToast: deps.showToast,
  });
  const flow = useCamFlowlineState({
    active: d.active,
    panel: d.panel,
    feature: d.feature,
    meshes: deps.meshes,
    selectedSolids: deps.selectedSolids,
    finishingDraft: d.finishingDraft,
    setFinishingDraft: d.setFinishingDraft,
    hasResultSegments: (d.result?.segments.length ?? 0) > 0,
  });

  return {
    setFeature: d.setFeature,
    state: {
      ...d,
      ...saves,
      ...opMgmt,
      ...runs,
      ...v3,
      ...laser,
      ...flow,
      featureLoaded: d.feature !== null,
      ensureLoaded: async () => {
        await saves.ensureLoaded();
      },
    },
  };
}

function useCamSessionBridge(
  runtime: AppRuntime,
  setFeature: ReturnType<typeof useCamDrafts>['setFeature'],
): CamFeatureSessionBridge {
  return useMemo<CamFeatureSessionBridge>(
    () => ({
      resolveCamProject: (curDoc) =>
        requireLoadedFeature(getLoadedCamFeature(), 'CAM Mode').resolveCamProject(curDoc),
      computeStockBox: (curMeshes, setup) => {
        const mod = requireLoadedFeature(getLoadedCamFeature(), 'CAM Mode');
        return mod.computeStockBox(
          mod.computeBodiesBoundsMm(mod.toIndexedMeshes(curMeshes)),
          setup,
        );
      },
      detectPartHoles: (curDoc, thick) =>
        getLoadedCamFeature()?.detectPartHoles(curDoc, thick) ?? [],
      computeCamGeometryHash: (curDoc, setup) =>
        getLoadedCamFeature()?.computeCamGeometryHash(curDoc, setup) ?? '',
      analyzeCamMeshIntake: (curMeshes) => {
        const mod = requireLoadedFeature(getLoadedCamFeature(), 'CAM Mode');
        return mod.analyzeCamMeshIntake(mod.toIndexedMeshes(curMeshes));
      },
      buildCamMachineVisual: (args) =>
        requireLoadedFeature(getLoadedCamFeature(), 'CAM Mode').buildCamMachineVisual(args),
      buildCamRailActions: (args) => getLoadedCamFeature()?.buildCamRailActions(args) ?? [],
      initDraftsOnEnter: async (curDoc, curState) => {
        const mod = await loadCamFeature();
        setFeature(mod);
        const camData = mod.resolveCamProject(curDoc);
        curState.setSetupDraft(camData.setup);
        curState.setFinishingDraft((cur) => mod.resolveFinishingDraft(mod, camData, cur));
        curState.setRoughingDraft((cur) => cur ?? mod.defaultRoughingDraft(mod));
        curState.setDrillingDraft((cur) => cur ?? mod.defaultDrillingDraft(mod));
        curState.setDraft25d((cur) => cur ?? mod.default25dDraft(mod));
        curState.setDraft4Axis((cur) => cur ?? mod.default4AxisDraft(mod, camData.setup));
        curState.setLaserDraft((cur) => cur ?? mod.defaultLaserDraft(camData.setup));
      },
      runStockSimAt: async (args) => {
        const mod = await loadCamFeature();
        return mod.runStockSimJob({ mod, runtime, ...args });
      },
      renderChrome: (props) => <LazyCamChrome {...props} />,
    }),
    [runtime, setFeature],
  );
}

/** App wrapper hosting the lazily loaded feature-owned CAM Mode (`Alt+6`) session. */
export function useCamSession(deps: CamSessionDeps) {
  const { runtime, doc, meshes, showToast } = deps;
  const host = useAppFeatureHost({
    runtime,
    getSelectedSolids: () => deps.selectedSolids ?? [],
    showToast,
  });
  const { state, setFeature } = useCamRunnerState(deps);
  const bridge = useCamSessionBridge(runtime, setFeature);
  const session = useFeatureCamSession({ host, doc, meshes, state, bridge });

  useRegisterFeatureSession(runtime.featureHostRegistry, {
    id: 'cam-session',
    featureId: 'cam-mode',
    modeId: 'cam',
    lazy: true,
    isActive: () => session.active,
  });

  const enterWithSetup = useCallback(
    async (
      setup: CamStockSetup,
      woodOpts?: {
        readonly materialLabel?: string;
        readonly reliefDepthMm?: number;
        readonly toolId?: string;
      },
    ) => {
      runtime.store.dispatch(setCamSetupCommand(setup));
      await session.enter();
      state.setSetupDraft(setup);
      if (woodOpts?.reliefDepthMm !== undefined) {
        const reliefDepthMm = woodOpts.reliefDepthMm;
        state.setRoughingDraft((cur) => ({
          kind: 'pocket-roughing',
          toolId: woodOpts.toolId ?? 'tool-flat-3175',
          stepoverMm: 1.4,
          stepdownMm: 1.5,
          stockToLeaveMm: 0.3,
          climb: cur?.climb ?? true,
          rampLeadIn: false,
          roughingStrategy: 'z-level',
          reliefMaxDepthMm: reliefDepthMm,
        }));
      }
      if (woodOpts?.materialLabel) {
        showToast(`CAM wood stock ready (${woodOpts.materialLabel})`);
      }
    },
    [runtime.store, session, showToast, state],
  );

  return { ...session, enterWithSetup };
}

export type CamSession = ReturnType<typeof useCamSession>;

export function withCamScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly contextName?: string | undefined;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(screenProps: T, cam: CamSession): T {
  if (!cam.active) return screenProps;
  return {
    ...screenProps,
    uiMode: 'cam',
    contextName: 'CAM',
    modeActions: cam.railActions,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || cam.panel !== 'none',
    viewChrome: (
      <>
        {screenProps.viewChrome}
        <PanelErrorBoundary
          boundaryId="cam-workspace"
          panelLabel="CAM workspace"
          placement="workspace"
          modeLabel="cam"
          onResetPanel={() => {
            resetRegisteredMode('cam');
          }}
        >
          {cam.panelChrome}
        </PanelErrorBoundary>
      </>
    ),
  };
}
