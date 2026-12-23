import { useCallback, useMemo, type ReactNode } from 'react';
import {
  setCamSetupCommand,
  type CamStockBox,
  type CamStockSetup,
  type CamTool,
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
import { useCamSavedSetupsHandlers } from './useCamSavedSetupsHandlers';

export type CamSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function pickSavedSetupProps(saved: ReturnType<typeof useCamSavedSetupsHandlers>) {
  return {
    savedSetups: saved.savedSetups,
    activeSetupId: saved.activeSetupId,
    setupMeta: saved.setupMeta,
    onChangeSetupMeta: saved.onChangeSetupMeta,
    onSelectSavedSetup: saved.onSelectSavedSetup,
    onSaveSetup: saved.onSaveSetup,
    onSaveSetupAs: saved.onSaveSetupAs,
    onDuplicateSetup: saved.onDuplicateSetup,
    onRenameSetup: saved.onRenameSetup,
    onDeleteSetup: saved.onDeleteSetup,
    hydrateSavedSetups: (
      curDoc: ProjectDocument,
      camData: Parameters<typeof saved.hydrateSavedSetups>[1],
    ) => {
      const mod = getLoadedCamFeature();
      return mod ? saved.hydrateSavedSetups(curDoc, camData, mod) : camData.setup;
    },
  };
}

function useCamRunnerState(deps: CamSessionDeps): {
  readonly state: CamRunnerStateSlice;
  readonly setFeature: ReturnType<typeof useCamDrafts>['setFeature'];
  readonly setResult: ReturnType<typeof useCamDrafts>['setResult'];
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
  const clearPreviews = useCallback(() => {
    d.setResult(null);
    d.setSimResult(null);
    d.setNcText(null);
  }, [d]);
  const saved = useCamSavedSetupsHandlers({
    runtime: deps.runtime,
    doc: deps.doc,
    setupDraft: d.setupDraft,
    setSetupDraft: d.setSetupDraft,
    ensureLoaded: saves.ensureLoaded,
    clearPreviews,
    showToast: deps.showToast,
  });
  const onApplySetup = useCallback(() => {
    if (!d.setupDraft) return;
    const draft = d.setupDraft;
    saves.onApplySetup();
    void saves.ensureLoaded().then((mod) => {
      saved.syncActiveOnApply(mod, draft);
    });
  }, [d.setupDraft, saved, saves]);

  return {
    setFeature: d.setFeature,
    setResult: d.setResult,
    state: {
      ...d,
      ...saves,
      onApplySetup,
      ...opMgmt,
      ...runs,
      ...v3,
      ...laser,
      ...flow,
      ...pickSavedSetupProps(saved),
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
        const activeSetup = curState.hydrateSavedSetups
          ? curState.hydrateSavedSetups(curDoc, camData)
          : camData.setup;
        curState.setSetupDraft(activeSetup);
        curState.setFinishingDraft((cur) => mod.resolveFinishingDraft(mod, camData, cur));
        curState.setRoughingDraft((cur) => cur ?? mod.defaultRoughingDraft(mod));
        curState.setDrillingDraft((cur) => cur ?? mod.defaultDrillingDraft(mod));
        curState.setDraft25d((cur) => cur ?? mod.default25dDraft(mod));
        curState.setDraft4Axis((cur) => cur ?? mod.default4AxisDraft(mod, activeSetup));
        curState.setLaserDraft((cur) => cur ?? mod.defaultLaserDraft(activeSetup));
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

function useEnterWithPcbIsolation(args: {
  readonly runtime: AppRuntime;
  readonly enter: () => Promise<void>;
  readonly setSetupDraft: (setup: CamStockSetup) => void;
  readonly setResult: ReturnType<typeof useCamDrafts>['setResult'];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  return useCallback(
    async (spec: {
      readonly setup: CamStockSetup;
      readonly stock: CamStockBox;
      readonly isolationTool: CamTool;
      readonly cutDepthMm: number;
      readonly isolationPasses: number;
      readonly traceWidthMm: number;
      readonly isolationLoops: {
        readonly regions: readonly {
          readonly outer: readonly { readonly x: number; readonly y: number }[];
          readonly islands: readonly (readonly { readonly x: number; readonly y: number }[])[];
        }[];
        readonly openChains: readonly (readonly { readonly x: number; readonly y: number }[])[];
      };
      readonly profileLabel: string;
      readonly drillCount: number;
      readonly dowelCount: number;
    }) => {
      args.runtime.store.dispatch(setCamSetupCommand(spec.setup));
      await args.enter();
      args.setSetupDraft(spec.setup);
      const mod = await loadCamFeature();
      const iso = mod.generatePcbIsolation25d({
        kind: 'pcb-isolation',
        loops: {
          regions: spec.isolationLoops.regions.map((r) => ({
            outer: [...r.outer],
            islands: r.islands.map((i) => [...i]),
          })),
          openChains: spec.isolationLoops.openChains.map((c) => [...c]),
        },
        stock: spec.stock,
        tool: spec.isolationTool,
        cutDepthMm: spec.cutDepthMm,
        stepdownMm: spec.cutDepthMm,
        stepoverMm: 0.15,
        pcbIsolationPasses: spec.isolationPasses,
        pcbTraceWidthMm: spec.traceWidthMm,
        climb: true,
      });
      args.setResult(iso);
      args.showToast(
        `PCB isolation ready (${spec.profileLabel}): ${String(iso.segments.length)} segs, ${String(spec.drillCount)} drills (${String(spec.dowelCount)} dowels)`,
        'success',
      );
    },
    [args],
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
  const { state, setFeature, setResult } = useCamRunnerState(deps);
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
  const enterWithPcbIsolation = useEnterWithPcbIsolation({
    runtime,
    enter: session.enter,
    setSetupDraft: state.setSetupDraft,
    setResult,
    showToast,
  });

  return { ...session, enterWithSetup, enterWithPcbIsolation };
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
