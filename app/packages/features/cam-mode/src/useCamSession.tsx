import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  CamOverlaySpec,
  CamProbeMacroKind,
  CamStockBox,
  CamStockSetup,
  HostBodyMeshView,
} from '@3da/core';
import type {
  CamChromeRenderProps,
  CamFeatureSessionBridge,
  CamFeatureSessionDeps,
  CamPanelKind,
  CamRunnerStateSlice,
} from './camSessionBridge';
import {
  useCylSimPlayback,
  useShowMillHead,
  useSimPlaybackLoop,
  useSimProgress,
  useSimSpeed,
  useStockSimRunner,
} from './useCamSimPlayback';
import { buildCamOverlaySpec, buildCarvedStockVisual } from './camSessionOverlay';
import type { CamToolpathResult, StockSimulationResult } from './index';

export type {
  CamChromeRenderProps,
  CamFeatureSessionBridge,
  CamFeatureSessionDeps,
  CamPanelKind,
  CamRunnerStateSlice,
} from './camSessionBridge';

type CamSimStateDeps = {
  readonly active: boolean;
  readonly panel: CamPanelKind;
  readonly meshes: readonly HostBodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly result: CamToolpathResult | null;
  readonly ncText: string | null;
  readonly activeToolId: string;
  readonly runStockSimAt: CamFeatureSessionBridge['runStockSimAt'];
  readonly runCylinderSimAt: (p01: number) => Promise<void>;
  readonly setBusy: (v: boolean) => void;
  readonly setSimResult: (r: StockSimulationResult | null) => void;
};

function useCleanViewChromeEscape(
  cleanStockView: boolean,
  setCleanStockView: (next: boolean) => void,
): void {
  useEffect(() => {
    if (!cleanStockView || typeof document === 'undefined') return undefined;
    document.body.dataset.camCleanView = 'true';
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setCleanStockView(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      delete document.body.dataset.camCleanView;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [cleanStockView, setCleanStockView]);
}

function useCamSimState(deps: CamSimStateDeps) {
  const { simSpeed, speedRef, onChangeSimSpeed } = useSimSpeed();
  const { showMillHeadAndHolder, onToggleShowMillHead } = useShowMillHead();
  const stock = useSimProgress();
  const { setPlaying: setSimPlaying, setProgress01: setSimProgress01 } = stock;
  const [simNcActive, setSimNcActive] = useState(false);
  const [cleanStockView, setCleanStockView] = useState(false);
  const cyl = useCylSimPlayback({
    active: deps.active,
    panel: deps.panel,
    speedRef,
    runCylinderSimAt: deps.runCylinderSimAt,
  });
  const { setPlaying: setCylPlaying } = cyl;
  const runSimAt = useStockSimRunner(deps);
  const { panel } = deps;
  useEffect(() => {
    if (panel !== 'simulate' && !cleanStockView) setSimPlaying(false);
    if (panel !== 'none') setCleanStockView(false);
  }, [cleanStockView, panel, setSimPlaying]);
  useCleanViewChromeEscape(cleanStockView, setCleanStockView);
  useSimPlaybackLoop({
    enabled: deps.active && (panel === 'simulate' || cleanStockView) && stock.playing,
    speedRef,
    progressRef: stock.progressRef,
    onProgress: setSimProgress01,
    onDone: () => {
      setSimPlaying(false);
    },
    run: (p01) => runSimAt(p01, simNcActive && deps.ncText ? deps.ncText : undefined),
  });
  const stopPlayback = useCallback(() => {
    setSimPlaying(false);
    setCylPlaying(false);
  }, [setCylPlaying, setSimPlaying]);
  const onScrubSim = useCallback(
    (p01: number) => {
      setSimProgress01(p01);
      setSimPlaying(false);
      void runSimAt(p01, simNcActive && deps.ncText ? deps.ncText : undefined);
    },
    [deps.ncText, runSimAt, setSimPlaying, setSimProgress01, simNcActive],
  );

  const onTogglePlaySim = useCallback(() => {
    setSimPlaying((p) => !p);
  }, [setSimPlaying]);
  const runSimNc = useCallback(() => {
    if (!deps.ncText) return;
    setSimNcActive(true);
    setSimProgress01(1);
    setSimPlaying(false);
    void runSimAt(1, deps.ncText);
  }, [deps.ncText, runSimAt, setSimPlaying, setSimProgress01]);
  return {
    simProgress01: stock.progress01,
    simPlaying: stock.playing,
    stopPlayback,
    simSpeed,
    onChangeSimSpeed,
    showMillHeadAndHolder,
    onToggleShowMillHead,
    cylProgress01: cyl.progress01,
    cylPlaying: cyl.playing,
    onScrubCylSim: cyl.onScrub,
    onTogglePlayCylSim: cyl.onTogglePlay,
    runCylinderSimFull: cyl.runFull,
    runSimAt,
    setSimNcActive,
    runSimNc,
    cleanStockView,
    setCleanStockView,
    onScrubSim,
    onTogglePlaySim,
  };
}

function buildCamPrimaryChromeHandlers(
  s: CamRunnerStateSlice,
  sim: ReturnType<typeof useCamSimState>,
) {
  return {
    onChangeSetup: (p: Partial<CamStockSetup>) => {
      s.setSetupDraft((c) => (c ? { ...c, ...p } : c));
    },
    onApplySetup: s.onApplySetup,
    onSelectSavedSetup: s.onSelectSavedSetup,
    onSaveSetup: s.onSaveSetup,
    onSaveSetupAs: s.onSaveSetupAs,
    onDuplicateSetup: s.onDuplicateSetup,
    onRenameSetup: s.onRenameSetup,
    onDeleteSetup: s.onDeleteSetup,
    onChangeSetupMeta: s.onChangeSetupMeta,
    onSelectTool: (id: string) => {
      s.setFinishingDraft((c) => (c ? { ...c, toolId: id } : c));
    },
    onSaveTool: s.onSaveTool,
    onDeleteTool: s.onDeleteTool,
    onImportTools: s.onImportTools,
    onChange25d: (p: Partial<NonNullable<CamRunnerStateSlice['draft25d']>>) => {
      s.setDraft25d((c) => (c ? { ...c, ...p } : c));
    },
    onGenerate25d: () => {
      void s.onGenerate25d();
    },
    onChange4Axis: (p: Partial<NonNullable<CamRunnerStateSlice['draft4Axis']>>) => {
      s.setDraft4Axis((c) => (c ? { ...c, ...p } : c));
    },
    onGenerate4Axis: () => {
      void s.onGenerate4Axis();
    },
    onRunCylinderSim: sim.runCylinderSimFull,
    onChangeLaser: (p: Partial<NonNullable<CamRunnerStateSlice['laserDraft']>>) => {
      s.setLaserDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateLaser: () => {
      void s.onGenerateLaser();
    },
    onSimulateLaser: (progress01?: number) => {
      void s.onSimulateLaser(progress01);
    },
    onDownloadTmpGcode: s.onDownloadTmpGcode,
    onDownloadFrameGcode: s.onDownloadFrameGcode,
    onEmitProbeNc: (nc: string, k: CamProbeMacroKind) => {
      s.onEmitProbeNc(nc, k);
    },
    onClosePanel: () => {
      s.setPanel('none');
      sim.stopPlayback();
    },
  };
}

function buildCamSecondaryChromeHandlers(
  s: CamRunnerStateSlice,
  sim: ReturnType<typeof useCamSimState>,
) {
  return {
    onChangeFinishing: (p: Parameters<CamChromeRenderProps['onChangeFinishing']>[0]) => {
      s.setFinishingDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateFinishing: () => {
      void s.onGenerateFinishing();
    },
    onChangeRoughing: (p: Parameters<CamChromeRenderProps['onChangeRoughing']>[0]) => {
      s.setRoughingDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateRoughing: () => {
      void s.onGenerateRoughing();
    },
    onChangeDrilling: (p: Parameters<CamChromeRenderProps['onChangeDrilling']>[0]) => {
      s.setDrillingDraft((c) => (c ? { ...c, ...p } : c));
    },
    onGenerateDrilling: () => {
      void s.onGenerateDrilling();
    },
    onToggleOpSuppressed: s.onToggleOpSuppressed,
    onRecalcOp: s.onRecalcOp,
    onDeleteOp: s.onDeleteOp,
    onChangePostDialect: s.onChangePostDialect,
    onScrubSim: sim.onScrubSim,
    onTogglePlaySim: sim.onTogglePlaySim,
    onRunSim: () => {
      sim.setSimNcActive(false);
      void sim.runSimAt(sim.simProgress01);
    },
    onRunSimNc: sim.runSimNc,
    onCleanStockView: () => {
      sim.setCleanStockView(true);
      s.setPanel('none');
      if (!sim.simPlaying) sim.stopPlayback();
    },
    onExportNc: s.onExportNc,
    onShareNc: s.onShareNc,
    onOpenPost: () => {
      void s.openPanel('post');
    },
    onOpen25d: () => {
      void s.openPanel('ops25d');
    },
    onOpenController: () => {
      void s.openPanel('controller');
    },
  };
}

function buildCamChromeProps(
  deps: CamFeatureSessionDeps,
  sim: ReturnType<typeof useCamSimState>,
  stockPreview: CamStockBox | null,
): CamChromeRenderProps {
  const { doc, meshes, state: s, bridge } = deps;
  const camProject = s.featureLoaded ? bridge.resolveCamProject(doc) : null;
  const tools = camProject?.tools ?? [];
  const sketches = Object.values(doc.nodes)
    .filter((n) => n.kind === 'sketch')
    .map((n) => ({ id: n.id, name: n.name }));
  return {
    active: s.active,
    panel: s.panel,
    camV2Enabled: true,
    camThreadMillEnabled: true,
    meshIntake:
      s.featureLoaded && s.panel === 'roughing' ? bridge.analyzeCamMeshIntake(meshes) : null,
    projectName: doc.name,
    setupDraft: s.setupDraft,
    savedSetups: s.savedSetups,
    activeSetupId: s.activeSetupId,
    materialId: s.setupMeta?.materialId,
    fixturePreset: s.setupMeta?.fixturePreset,
    flipAxis: s.setupMeta?.flipAxis,
    showPlateGrid: s.setupMeta?.showPlateGrid,
    plateGridKind: s.setupMeta?.plateGridKind,
    clamps: s.setupMeta?.clamps,
    notes: s.setupMeta?.notes,
    stockPreview,
    tools,
    sketches,
    operations: camProject?.operations ?? [],
    currentGeometryHash:
      s.featureLoaded && s.setupDraft ? bridge.computeCamGeometryHash(doc, s.setupDraft) : '',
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
    detectedHoles: s.featureLoaded
      ? bridge.detectPartHoles(doc, stockPreview ? stockPreview.max.z - stockPreview.min.z : 10)
      : [],
    busy: s.busy,
    progressText: s.progressText,
    result: s.result,
    rotaryResult: s.rotaryResult,
    cylSimResult: s.cylSimResult,
    drillResult: s.drillResult,
    ncText: s.ncText,
    simProgress01: sim.simProgress01,
    simPlaying: sim.simPlaying,
    simSpeed: sim.simSpeed,
    onChangeSimSpeed: sim.onChangeSimSpeed,
    showMillHeadAndHolder: sim.showMillHeadAndHolder,
    onToggleShowMillHead: sim.onToggleShowMillHead,
    cylProgress01: sim.cylProgress01,
    cylPlaying: sim.cylPlaying,
    onScrubCylSim: sim.onScrubCylSim,
    onTogglePlayCylSim: sim.onTogglePlayCylSim,
    simResult: s.simResult,
    ...buildCamPrimaryChromeHandlers(s, sim),
    ...buildCamSecondaryChromeHandlers(s, sim),
  };
}

function useCamLifecycle(
  deps: CamFeatureSessionDeps,
  stopPlayback: () => void,
  clearCleanView: () => void,
) {
  const { host, state: s, bridge } = deps;
  const enter = useCallback(async () => {
    clearCleanView();
    s.setActive(true);
    await bridge.initDraftsOnEnter(host.document.getDocument(), s);
  }, [bridge, clearCleanView, host.document, s]);

  const exit = useCallback(() => {
    s.setActive(false);
    s.setPanel('none');
    s.setBusy(false);
    clearCleanView();
    stopPlayback();
  }, [clearCleanView, s, stopPlayback]);

  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'cam-session',
        modeId: 'cam',
        isActive: () => s.active,
        cancel: exit,
      }),
    [exit, host.modeHost, s.active],
  );
  return { enter, exit };
}

function useCamOverlayAndRail(
  deps: CamFeatureSessionDeps,
  simProgress01: number,
  cylProgress01: number,
  cleanStockView: boolean,
  showMillHeadAndHolder: boolean,
  simPlaying: boolean,
  stockPreview: CamStockBox | null,
  tools: ReturnType<CamFeatureSessionBridge['resolveCamProject']>['tools'],
  opsCount: number,
) {
  const { state: s, bridge } = deps;
  const { active, featureLoaded, panel } = s;
  const overlay = useMemo<CamOverlaySpec | null>(
    () =>
      active && featureLoaded && stockPreview
        ? buildCamOverlaySpec({
            s,
            bridge,
            panel,
            stockPreview,
            tools,
            simProgress01,
            cylProgress01,
            cleanStockView,
            showMillHeadAndHolder,
            simPlaying,
          })
        : null,
    [
      active,
      bridge,
      cleanStockView,
      cylProgress01,
      featureLoaded,
      panel,
      s,
      showMillHeadAndHolder,
      simPlaying,
      simProgress01,
      stockPreview,
      tools,
    ],
  );

  const railActions = useMemo(
    () =>
      featureLoaded
        ? bridge.buildCamRailActions({
            panel,
            hasNc: s.ncText !== null,
            hasToolpath: (s.result?.segments.length ?? 0) > 0,
            hasOps: opsCount > 0,
            onOpenPanel: (k) => {
              if (k !== 'none') void s.openPanel(k);
            },
            onPost: s.onExportNc,
          })
        : [],
    [bridge, featureLoaded, opsCount, panel, s],
  );

  return { overlay, railActions };
}

/** Feature-owned CAM Mode (`Alt+6`) session hook using `FeatureHostContext`. */
export function useCamSession(deps: CamFeatureSessionDeps) {
  const { doc, meshes, state: s, bridge } = deps;
  const { active, featureLoaded, panel, setupDraft } = s;
  const sim = useCamSimState({
    active,
    panel,
    meshes,
    setupDraft,
    result: s.result,
    ncText: s.ncText,
    activeToolId: s.activeToolId,
    runStockSimAt: bridge.runStockSimAt,
    runCylinderSimAt: s.onRunCylinderSim,
    setBusy: s.setBusy,
    setSimResult: s.setSimResult,
  });
  const clearCleanView = useCallback(() => {
    sim.setCleanStockView(false);
  }, [sim]);
  const { enter, exit } = useCamLifecycle(deps, sim.stopPlayback, clearCleanView);

  const camProject = useMemo(
    () => (featureLoaded ? bridge.resolveCamProject(doc) : null),
    [bridge, doc, featureLoaded],
  );
  const stockPreview = useMemo(
    () =>
      featureLoaded && camProject
        ? bridge.computeStockBox(meshes, setupDraft ?? camProject.setup)
        : null,
    [bridge, camProject, featureLoaded, meshes, setupDraft],
  );
  const carvedStockVisual = useMemo(
    () => buildCarvedStockVisual(s, stockPreview),
    [s, stockPreview],
  );
  const { overlay, railActions } = useCamOverlayAndRail(
    deps,
    sim.simProgress01,
    sim.cylProgress01,
    sim.cleanStockView,
    sim.showMillHeadAndHolder,
    sim.simPlaying,
    stockPreview,
    camProject?.tools ?? [],
    camProject?.operations.length ?? 0,
  );

  const panelChrome: ReactNode =
    active && panel !== 'none'
      ? bridge.renderChrome(buildCamChromeProps(deps, sim, stockPreview))
      : null;

  return {
    active,
    panel,
    enter,
    exit,
    overlay,
    railActions,
    panelChrome,
    ncText: s.ncText,
    carvedStockVisual,
  };
}
