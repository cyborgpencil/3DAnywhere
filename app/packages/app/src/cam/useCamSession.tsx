import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CamStockBox, CamStockSetup, ProjectDocument } from '@3da/core';
import type { CamOverlaySpec } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  CamToolpathResult,
  DrillingDraft,
  DrillingToolpathResult,
  FinishingDraft,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import type { CamFeatureModule } from './camLoader';
import { CamPanelsChrome, type CamPanelKind } from './CamPanelsChrome';
import {
  buildCamRailActions,
  defaultDrillingDraft,
  defaultRoughingDraft,
  resolveFinishingDraft,
  runStockSimJob,
  toIndexedMeshes,
  useCamRunHandlers,
  useCamSaveHandlers,
} from './camSessionHelpers';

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
  readonly activeToolId: string;
  readonly ensureLoaded: () => Promise<CamFeatureModule>;
  readonly setBusy: (v: boolean) => void;
  readonly setSimResult: (r: StockSimulationResult | null) => void;
}) {
  const [simProgress01, setSimProgress01] = useState(1);
  const [simPlaying, setSimPlaying] = useState(false);

  const runSimAt = useCallback(
    async (p01: number) => {
      if (!deps.result || deps.result.segments.length === 0) return;
      const mod = await deps.ensureLoaded();
      deps.setBusy(true);
      try {
        const res = await runStockSimJob({
          mod,
          runtime: deps.runtime,
          meshes: deps.meshes,
          setupDraft: deps.setupDraft,
          toolId: deps.activeToolId,
          segments: deps.result.segments,
          progress01: p01,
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

  return { simProgress01, simPlaying, setSimPlaying, runSimAt, onScrubSim, onTogglePlaySim };
}

function useCamDrafts() {
  const [active, setActive] = useState(false);
  const [feature, setFeature] = useState<CamFeatureModule | null>(null);
  const [panel, setPanel] = useState<CamPanelKind>('none');
  const [setupDraft, setSetupDraft] = useState<CamStockSetup | null>(null);
  const [finishingDraft, setFinishingDraft] = useState<FinishingDraft | null>(null);
  const [roughingDraft, setRoughingDraft] = useState<RoughingDraft | null>(null);
  const [drillingDraft, setDrillingDraft] = useState<DrillingDraft | null>(null);
  const [activeToolId, setActiveToolId] = useState('tool-ball-3');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [result, setResult] = useState<CamToolpathResult | null>(null);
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
    activeToolId,
    setActiveToolId,
    busy,
    setBusy,
    progressText,
    setProgressText,
    result,
    setResult,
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
  const runs = useCamRunHandlers(opsDeps, saves.ensureLoaded, saves.openPanel);
  const sim = useCamSimState({
    active: d.active,
    panel: d.panel,
    runtime: deps.runtime,
    meshes: deps.meshes,
    setupDraft: d.setupDraft,
    result: d.result,
    activeToolId: d.activeToolId,
    ensureLoaded: saves.ensureLoaded,
    setBusy: d.setBusy,
    setSimResult: d.setSimResult,
  });
  return { doc: deps.doc, ...d, ...saves, ...runs, ...sim };
}

function renderCamChrome(
  s: ReturnType<typeof useCamState>,
  stockPreview: CamStockBox | null,
): ReactNode {
  const camProject = s.feature ? s.feature.resolveCamProject(s.doc) : null;
  const tools = camProject?.tools ?? [];
  const holes = s.feature
    ? s.feature.detectPartHoles(s.doc, stockPreview ? stockPreview.max.z - stockPreview.min.z : 10)
    : [];
  return (
    <CamPanelsChrome
      active={s.active}
      panel={s.panel}
      setupDraft={s.setupDraft}
      stockPreview={stockPreview}
      tools={tools}
      selectedToolId={s.finishingDraft?.toolId ?? tools[0]?.id ?? 'tool-ball-3'}
      finishingDraft={s.finishingDraft}
      roughingDraft={s.roughingDraft}
      drillingDraft={s.drillingDraft}
      detectedHoles={holes}
      busy={s.busy}
      progressText={s.progressText}
      result={s.result}
      drillResult={s.drillResult}
      ncText={s.ncText}
      simProgress01={s.simProgress01}
      simPlaying={s.simPlaying}
      simResult={s.simResult}
      onChangeSetup={(p) => {
        s.setSetupDraft((c) => (c ? { ...c, ...p } : c));
      }}
      onApplySetup={s.onApplySetup}
      onSelectTool={(id) => {
        s.setFinishingDraft((c) => (c ? { ...c, toolId: id } : c));
      }}
      onSaveTool={s.onSaveTool}
      onChangeFinishing={(p) => {
        s.setFinishingDraft((c) => (c ? { ...c, ...p } : c));
      }}
      onGenerateFinishing={() => {
        void s.onGenerateFinishing();
      }}
      onChangeRoughing={(p) => {
        s.setRoughingDraft((c) => (c ? { ...c, ...p } : c));
      }}
      onGenerateRoughing={() => {
        void s.onGenerateRoughing();
      }}
      onChangeDrilling={(p) => {
        s.setDrillingDraft((c) => (c ? { ...c, ...p } : c));
      }}
      onGenerateDrilling={() => {
        void s.onGenerateDrilling();
      }}
      onScrubSim={s.onScrubSim}
      onTogglePlaySim={s.onTogglePlaySim}
      onRunSim={() => {
        void s.runSimAt(s.simProgress01);
      }}
      onExportNc={s.onExportNc}
      onClosePanel={() => {
        s.setPanel('none');
        s.setSimPlaying(false);
      }}
    />
  );
}

/** Lazily loads and coordinates CAM Mode state, worker jobs, viewport overlay, and dialogs. */
export function useCamSession(deps: CamSessionDeps) {
  const s = useCamState(deps);
  const { runtime, doc, meshes } = deps;
  const { active, setActive, feature, panel, setPanel, setupDraft, setSetupDraft } = s;
  const {
    setFinishingDraft,
    setRoughingDraft,
    setDrillingDraft,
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
  }, [
    ensureLoaded,
    runtime.store,
    setActive,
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

  const camProject = useMemo(
    () => (feature ? feature.resolveCamProject(doc) : null),
    [doc, feature],
  );
  const stockPreview: CamStockBox | null = useMemo(() => {
    if (!active || !feature || !camProject) return null;
    return feature.computeStockBox(
      feature.computeBodiesBoundsMm(toIndexedMeshes(meshes)),
      setupDraft ?? camProject.setup,
    );
  }, [active, camProject, feature, meshes, setupDraft]);

  const overlay: CamOverlaySpec | null = useMemo(() => {
    if (!active || !stockPreview) return null;
    return {
      stock: stockPreview,
      segments: s.result?.segments ?? [],
      stockMesh: panel === 'simulate' ? s.simResult?.stockMesh : undefined,
    };
  }, [active, panel, s.result, s.simResult, stockPreview]);

  const railActions = useMemo(
    () =>
      buildCamRailActions({
        panel,
        hasNc: s.ncText !== null,
        hasToolpath: (s.result?.segments.length ?? 0) > 0,
        onOpenPanel: (k) => {
          void s.openPanel(k);
        },
        onPost: s.onExportNc,
      }),
    [panel, s],
  );

  const panelChrome = renderCamChrome(s, stockPreview);
  return { active, panel, enter, exit, overlay, railActions, panelChrome, ncText: s.ncText };
}

export type CamSession = ReturnType<typeof useCamSession>;

export function withCamScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly modeActions?: readonly LeftRailPartAction[] | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(screenProps: T, cam: CamSession): T {
  if (!cam.active) return screenProps;
  return {
    ...screenProps,
    uiMode: 'cam',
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
