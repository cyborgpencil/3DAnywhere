import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  isFeatureEnabled,
  type CamProbeMacroKind,
  type CamStockBox,
  type CamStockSetup,
  type ProjectDocument,
} from '@3da/core';
import type { CamOverlaySpec, ModelSelectionRef } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam25dDraft,
  Cam4AxisDraft,
  CamToolpathResult,
  DrillingDraft,
  FinishingDraft,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import type { CamFeatureModule } from './camLoader';
import { LazyCamChrome } from './LazyCamChrome';
import type { CamPanelKind } from './camPanelTypes';
import {
  useCamDrafts,
  useCamOpManagementHandlers,
  useCamRunHandlers,
  useCamSaveHandlers,
} from './camSessionHelpers';
import { useCamV3Handlers } from './camV3Runners';
import { pickLaserChromeHandlers, useCamLaserHandlers } from './camLaserRunners';
import { useCamFlowlineState } from './useCamFlowlineState';

export type CamSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly selectedSolids?: readonly ModelSelectionRef[] | undefined;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function useCamSimState(deps: {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly activeToolId: string;
  readonly ensureLoaded: () => Promise<CamFeatureModule>;
  readonly setBusy: (v: boolean) => void;
  readonly setSimResult: (r: StockSimulationResult | null) => void;
}) {
  const [simProgress01, setSimProgress01] = useState(1);
  const [simPlaying, setSimPlaying] = useState(false);

  const runSimAt = useCallback(
    async (p01: number, gcodeText?: string) => {
      if (!gcodeText && (!deps.result || deps.result.segments.length === 0)) return;
      const mod = await deps.ensureLoaded();
      deps.setBusy(true);
      try {
        const res = await mod.runStockSimJob({
          mod,
          runtime: deps.runtime,
          meshes: deps.meshes,
          setupDraft: deps.setupDraft,
          toolId: deps.activeToolId,
          segments: deps.result?.segments ?? [],
          progress01: p01,
          gcodeText,
        });
        if (res) deps.setSimResult(res);
      } catch {
        // Ignore superseded / cancelled simulation ticks during fast scrub.
      } finally {
        deps.setBusy(false);
      }
    },
    [deps],
  );

  useEffect(() => {
    if (!deps.active || deps.panel !== 'simulate' || !simPlaying) return undefined;
    const id = setInterval(() => {
      setSimProgress01((cur) => {
        const next = cur >= 1 ? 0.1 : Math.min(1, Number((cur + 0.15).toFixed(2)));
        void runSimAt(next);
        if (next >= 1) setSimPlaying(false);
        return next;
      });
    }, 350);
    return () => {
      clearInterval(id);
    };
  }, [deps.active, deps.panel, runSimAt, simPlaying]);

  const onScrubSim = useCallback(
    (p01: number) => {
      setSimProgress01(p01);
      setSimPlaying(false);
      void runSimAt(p01);
    },
    [runSimAt],
  );

  const onTogglePlaySim = useCallback(() => {
    setSimPlaying((p) => !p);
  }, []);

  const runSimNc = useCallback(() => {
    if (!deps.ncText) return;
    setSimProgress01(1);
    setSimPlaying(false);
    void runSimAt(1, deps.ncText);
  }, [deps.ncText, runSimAt]);

  return {
    simProgress01,
    simPlaying,
    setSimPlaying,
    runSimAt,
    runSimNc,
    onScrubSim,
    onTogglePlaySim,
  };
}

function useCamState(deps: CamSessionDeps) {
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
  const sim = useCamSimState({
    active: d.active,
    panel: d.panel,
    runtime: deps.runtime,
    meshes: deps.meshes,
    setupDraft: d.setupDraft,
    result: d.result,
    ncText: d.ncText,
    activeToolId: d.activeToolId,
    ensureLoaded: saves.ensureLoaded,
    setBusy: d.setBusy,
    setSimResult: d.setSimResult,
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
    doc: deps.doc,
    meshes: deps.meshes,
    ...d,
    ...flow,
    ...saves,
    ...opMgmt,
    ...runs,
    ...v3,
    ...laser,
    ...sim,
  };
}

function renderCamChrome(
  s: ReturnType<typeof useCamState>,
  stockPreview: CamStockBox | null,
): ReactNode {
  if (!s.active || s.panel === 'none') return null;
  return <LazyCamChrome {...buildCamChromeProps(s, stockPreview)} />;
}

function buildCamChromeHandlers(s: ReturnType<typeof useCamState>) {
  return {
    onChangeSetup: (p: Partial<CamStockSetup>) => {
      s.setSetupDraft((c) => (c ? { ...c, ...p } : c));
    },
    onApplySetup: s.onApplySetup,
    onSelectTool: (id: string) => {
      s.setFinishingDraft((c) => (c ? { ...c, toolId: id } : c));
    },
    onSaveTool: s.onSaveTool,
    onImportTools: s.onImportTools,
    onChange25d: (p: Partial<Cam25dDraft>) => {
      s.setDraft25d((c) => (c ? { ...c, ...p } : c));
    },
    onGenerate25d: () => {
      void s.onGenerate25d();
    },
    onChange4Axis: (p: Partial<Cam4AxisDraft>) => {
      s.setDraft4Axis((c) => (c ? { ...c, ...p } : c));
    },
    onGenerate4Axis: () => {
      void s.onGenerate4Axis();
    },
    onRunCylinderSim: () => {
      void s.onRunCylinderSim();
    },
    ...pickLaserChromeHandlers(s),
    onEmitProbeNc: (nc: string, k: CamProbeMacroKind) => {
      s.onEmitProbeNc(nc, k);
    },
    onChangeFinishing: (p: Partial<FinishingDraft>) => {
      s.setFinishingDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateFinishing: () => {
      void s.onGenerateFinishing();
    },
    onChangeRoughing: (p: Partial<RoughingDraft>) => {
      s.setRoughingDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateRoughing: () => {
      void s.onGenerateRoughing();
    },
    onChangeDrilling: (p: Partial<DrillingDraft>) => {
      s.setDrillingDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateDrilling: () => {
      void s.onGenerateDrilling();
    },
    onToggleOpSuppressed: s.onToggleOpSuppressed,
    onRecalcOp: s.onRecalcOp,
    onDeleteOp: s.onDeleteOp,
    onChangePostDialect: s.onChangePostDialect,
    onScrubSim: s.onScrubSim,
    onTogglePlaySim: s.onTogglePlaySim,
    onRunSim: () => {
      void s.runSimAt(s.simProgress01);
    },
    onRunSimNc: s.runSimNc,
    onExportNc: s.onExportNc,
    onOpenPost: () => {
      void s.openPanel('post');
    },
    onOpen25d: () => {
      void s.openPanel('ops25d');
    },
    onClosePanel: () => {
      s.setPanel('none');
      s.setSimPlaying(false);
    },
  };
}

function buildCamChromeProps(s: ReturnType<typeof useCamState>, stockPreview: CamStockBox | null) {
  const camV2Enabled = isFeatureEnabled('camV2');
  const camProject = s.feature ? s.feature.resolveCamProject(s.doc) : null;
  const tools = camProject?.tools ?? [];
  const holes = s.feature
    ? s.feature.detectPartHoles(s.doc, stockPreview ? stockPreview.max.z - stockPreview.min.z : 10)
    : [];
  const currentGeometryHash =
    s.feature && s.setupDraft ? s.feature.computeCamGeometryHash(s.doc, s.setupDraft) : '';
  const meshIntake =
    camV2Enabled && s.feature && s.panel === 'roughing'
      ? s.feature.analyzeCamMeshIntake(s.feature.toIndexedMeshes(s.meshes))
      : null;
  return {
    active: s.active,
    panel: s.panel,
    camV2Enabled,
    camThreadMillEnabled: isFeatureEnabled('camThreadMill'),
    meshIntake,
    projectName: s.doc.name,
    setupDraft: s.setupDraft,
    stockPreview,
    tools,
    operations: camProject?.operations ?? [],
    currentGeometryHash,
    selectedToolId: s.finishingDraft?.toolId ?? tools[0]?.id ?? 'tool-ball-3',
    finishingDraft: s.finishingDraft,
    flowlineFaces: s.flowOpts.faces,
    flowlineGuides: s.flowOpts.guides,
    flowlinePickTarget: s.flowlinePickTarget,
    onFlowlinePickTarget: s.setFlowlinePickTarget,
    roughingDraft: s.roughingDraft,
    drillingDraft: s.drillingDraft,
    draft25d: s.draft25d,
    draft4Axis: s.draft4Axis,
    laserDraft: s.laserDraft,
    laserResult: s.laserResult,
    laserSimResult: s.laserSimResult,
    lastLaserExportLabel: s.lastExportLabel,
    detectedHoles: holes,
    busy: s.busy,
    progressText: s.progressText,
    result: s.result,
    rotaryResult: s.rotaryResult,
    cylSimResult: s.cylSimResult,
    drillResult: s.drillResult,
    ncText: s.ncText,
    simProgress01: s.simProgress01,
    simPlaying: s.simPlaying,
    simResult: s.simResult,
    ...buildCamChromeHandlers(s),
  };
}

function machineVisualArgs(
  stockPreview: CamStockBox,
  panel: CamPanelKind,
  s: ReturnType<typeof useCamState>,
  tools: ReturnType<CamFeatureModule['resolveCamProject']>['tools'],
) {
  const toolId =
    panel === 'roughing'
      ? (s.roughingDraft?.toolId ?? s.activeToolId)
      : panel === 'drilling'
        ? (s.drillingDraft?.toolId ?? s.activeToolId)
        : (s.finishingDraft?.toolId ?? s.activeToolId);
  return {
    stockPreview,
    panel,
    toolId,
    segments: s.result?.segments ?? [],
    simProgress01: s.simProgress01,
    hasSimMesh: Boolean(s.simResult?.stockMesh),
    tools,
  };
}

function useCamLifecycle(runtime: AppRuntime, s: ReturnType<typeof useCamState>) {
  const {
    active,
    setActive,
    setPanel,
    setSetupDraft,
    setFinishingDraft,
    setRoughingDraft,
    setDrillingDraft,
    setDraft25d,
    setDraft4Axis,
    setLaserDraft,
    setBusy,
    setSimPlaying,
    ensureLoaded,
  } = s;
  const enter = useCallback(async () => {
    setActive(true);
    const mod = await ensureLoaded();
    const camData = mod.resolveCamProject(runtime.store.getDocument());
    setSetupDraft(camData.setup);
    setFinishingDraft((cur) => mod.resolveFinishingDraft(mod, camData, cur));
    setRoughingDraft((cur) => cur ?? mod.defaultRoughingDraft(mod));
    setDrillingDraft((cur) => cur ?? mod.defaultDrillingDraft(mod));
    setDraft25d((cur) => cur ?? mod.default25dDraft(mod));
    setDraft4Axis((cur) => cur ?? mod.default4AxisDraft(mod, camData.setup));
    setLaserDraft((cur) => cur ?? mod.defaultLaserDraft(camData.setup));
  }, [
    ensureLoaded,
    runtime.store,
    setActive,
    setDraft25d,
    setDraft4Axis,
    setLaserDraft,
    setDrillingDraft,
    setFinishingDraft,
    setRoughingDraft,
    setSetupDraft,
  ]);

  const exit = useCallback(() => {
    setActive(false);
    setPanel('none');
    setBusy(false);
    setSimPlaying(false);
  }, [setActive, setBusy, setPanel, setSimPlaying]);

  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'cam-session',
        modeId: 'cam',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, runtime.modeHost],
  );
  return { enter, exit };
}

/** Lazily loads and coordinates CAM Mode state, worker jobs, viewport overlay, and dialogs. */
export function useCamSession(deps: CamSessionDeps) {
  const s = useCamState(deps);
  const { runtime, doc, meshes } = deps;
  const { active, feature, panel, setupDraft } = s;
  const { enter, exit } = useCamLifecycle(runtime, s);

  const camProject = useMemo(
    () => (feature ? feature.resolveCamProject(doc) : null),
    [doc, feature],
  );
  const stockPreview = useMemo(
    () =>
      active && feature && camProject
        ? feature.computeStockBox(
            feature.computeBodiesBoundsMm(feature.toIndexedMeshes(meshes)),
            setupDraft ?? camProject.setup,
          )
        : null,
    [active, camProject, feature, meshes, setupDraft],
  );
  const overlay = useMemo<CamOverlaySpec | null>(
    () =>
      active && feature && stockPreview
        ? {
            stock: stockPreview,
            segments: s.result?.segments ?? [],
            stockMesh: panel === 'simulate' ? s.simResult?.stockMesh : undefined,
            heightfield:
              panel === 'simulate' && s.simResult
                ? {
                    stock: stockPreview,
                    nx: s.simResult.heightfield.nx,
                    ny: s.simResult.heightfield.ny,
                    heights: s.simResult.heightfield.heights,
                    gougeMask: s.simResult.heightfield.gougeMask,
                    dirtyRect: s.simResult.heightfield.dirtyRect,
                  }
                : null,
            simBackend: panel === 'simulate' ? s.simResult?.simBackend : undefined,
            guideCurves: s.flowlineGuideCurves.length > 0 ? s.flowlineGuideCurves : undefined,
            machine: feature.buildCamMachineVisual(
              machineVisualArgs(stockPreview, panel, s, camProject?.tools ?? []),
            ),
          }
        : null,
    [active, camProject?.tools, feature, panel, s, stockPreview],
  );
  const railActions = useMemo(
    () =>
      feature
        ? feature.buildCamRailActions({
            panel,
            hasNc: s.ncText !== null,
            hasToolpath: (s.result?.segments.length ?? 0) > 0,
            hasOps: (camProject?.operations.length ?? 0) > 0,
            onOpenPanel: (k) => {
              void s.openPanel(k);
            },
            onPost: s.onExportNc,
          })
        : [],
    [camProject?.operations.length, feature, panel, s],
  );
  return {
    active,
    panel,
    enter,
    exit,
    overlay,
    railActions,
    panelChrome: renderCamChrome(s, stockPreview),
    ncText: s.ncText,
  };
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
