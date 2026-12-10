import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  isFeatureEnabled,
  type CamProbeMacroKind,
  type CamStockBox,
  type CamStockSetup,
  type ProjectDocument,
} from '@3da/core';
import type { CamOverlaySpec } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam25dDraft,
  Cam4AxisDraft,
  CamRotaryToolpathResult,
  CamToolpathResult,
  CylinderSimulationResult,
  DrillingDraft,
  DrillingToolpathResult,
  FinishingDraft,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import type { CamFeatureModule } from './camLoader';
import { CamPanelsChrome, type CamPanelKind } from './CamPanelsChrome';
import {
  default25dDraft,
  defaultDrillingDraft,
  defaultRoughingDraft,
  resolveFinishingDraft,
  toIndexedMeshes,
} from './camJobRunners';
import {
  buildCamRailActions,
  useCamOpManagementHandlers,
  useCamRunHandlers,
  useCamSaveHandlers,
} from './camSessionHelpers';
import { runStockSimJob } from './camV2Runners';
import { default4AxisDraft, useCamV3Handlers } from './camV3Runners';
import { buildCamMachineVisual } from './camVisualHelpers';

export type CamSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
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
        const res = await runStockSimJob({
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

function useCamDrafts() {
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<CamFeatureModule | null>(null);
  const [panel, setPanel] = useState<CamPanelKind>('none');
  const [setupDraft, setSetupDraft] = useState<CamStockSetup | null>(null);
  const [finishingDraft, setFinishingDraft] = useState<FinishingDraft | null>(null);
  const [roughingDraft, setRoughingDraft] = useState<RoughingDraft | null>(null);
  const [drillingDraft, setDrillingDraft] = useState<DrillingDraft | null>(null);
  const [draft25d, setDraft25d] = useState<Cam25dDraft | null>(null);
  const [draft4Axis, setDraft4Axis] = useState<Cam4AxisDraft | null>(null);
  const [opResults, setOpResults] = useState<Readonly<Record<string, CamToolpathResult>>>({});
  const [activeToolId, setActiveToolId] = useState('tool-ball-3');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [result, setResult] = useState<CamToolpathResult | null>(null);
  const [rotaryResult, setRotaryResult] = useState<CamRotaryToolpathResult | null>(null);
  const [cylSimResult, setCylSimResult] = useState<CylinderSimulationResult | null>(null);
  const [drillResult, setDrillResult] = useState<DrillingToolpathResult | null>(null);
  const [simResult, setSimResult] = useState<StockSimulationResult | null>(null);
  const [ncText, setNcText] = useState<string | null>(null);
  return {
    active,
    setActive,
    feature,
    setFeature,
    panel,
    setPanel,
    setupDraft,
    setSetupDraft,
    finishingDraft,
    setFinishingDraft,
    roughingDraft,
    setRoughingDraft,
    drillingDraft,
    setDrillingDraft,
    draft25d,
    setDraft25d,
    draft4Axis,
    setDraft4Axis,
    opResults,
    setOpResults,
    activeToolId,
    setActiveToolId,
    busy,
    setBusy,
    progressText,
    setProgressText,
    result,
    setResult,
    rotaryResult,
    setRotaryResult,
    cylSimResult,
    setCylSimResult,
    drillResult,
    setDrillResult,
    simResult,
    setSimResult,
    ncText,
    setNcText,
  };
}

function useCamState(deps: CamSessionDeps) {
  const d = useCamDrafts();
  const opsDeps = { ...deps, ...d };
  const saves = useCamSaveHandlers(opsDeps);
  const opMgmt = useCamOpManagementHandlers(opsDeps, saves.ensureLoaded, saves.openPanel);
  const runs = useCamRunHandlers(opsDeps, saves.ensureLoaded);
  const v3 = useCamV3Handlers(opsDeps, saves.ensureLoaded);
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
  return { doc: deps.doc, meshes: deps.meshes, ...d, ...saves, ...opMgmt, ...runs, ...v3, ...sim };
}

function renderCamChrome(
  s: ReturnType<typeof useCamState>,
  stockPreview: CamStockBox | null,
): ReactNode {
  return <CamPanelsChrome {...buildCamChromeProps(s, stockPreview)} />;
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
      ? s.feature.analyzeCamMeshIntake(toIndexedMeshes(s.meshes))
      : null;
  return {
    active: s.active,
    panel: s.panel,
    camV2Enabled,
    meshIntake,
    projectName: s.doc.name,
    setupDraft: s.setupDraft,
    stockPreview,
    tools,
    operations: camProject?.operations ?? [],
    currentGeometryHash,
    selectedToolId: s.finishingDraft?.toolId ?? tools[0]?.id ?? 'tool-ball-3',
    finishingDraft: s.finishingDraft,
    roughingDraft: s.roughingDraft,
    drillingDraft: s.drillingDraft,
    draft25d: s.draft25d,
    draft4Axis: s.draft4Axis,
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
    setBusy,
    setSimPlaying,
    ensureLoaded,
  } = s;
  const enter = useCallback(async () => {
    setActive(true);
    const mod = await ensureLoaded();
    const camData = mod.resolveCamProject(runtime.store.getDocument());
    setSetupDraft(camData.setup);
    setFinishingDraft((cur) => resolveFinishingDraft(mod, camData, cur));
    setRoughingDraft((cur) => cur ?? defaultRoughingDraft(mod));
    setDrillingDraft((cur) => cur ?? defaultDrillingDraft(mod));
    setDraft25d((cur) => cur ?? default25dDraft(mod));
    setDraft4Axis((cur) => cur ?? default4AxisDraft(mod, camData.setup));
  }, [
    ensureLoaded,
    runtime.store,
    setActive,
    setDraft25d,
    setDraft4Axis,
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
            feature.computeBodiesBoundsMm(toIndexedMeshes(meshes)),
            setupDraft ?? camProject.setup,
          )
        : null,
    [active, camProject, feature, meshes, setupDraft],
  );
  const overlay = useMemo<CamOverlaySpec | null>(
    () =>
      active && stockPreview
        ? {
            stock: stockPreview,
            segments: s.result?.segments ?? [],
            stockMesh: panel === 'simulate' ? s.simResult?.stockMesh : undefined,
            machine: buildCamMachineVisual(
              machineVisualArgs(stockPreview, panel, s, camProject?.tools ?? []),
            ),
          }
        : null,
    [active, camProject?.tools, panel, s, stockPreview],
  );
  const railActions = useMemo(
    () =>
      buildCamRailActions({
        panel,
        hasNc: s.ncText !== null,
        hasToolpath: (s.result?.segments.length ?? 0) > 0,
        hasOps: (camProject?.operations.length ?? 0) > 0,
        onOpenPanel: (k) => {
          void s.openPanel(k);
        },
        onPost: s.onExportNc,
      }),
    [camProject?.operations.length, panel, s],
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
        {cam.panelChrome}
      </>
    ),
  };
}
