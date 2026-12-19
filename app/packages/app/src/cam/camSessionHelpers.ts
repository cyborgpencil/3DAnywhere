import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import {
  removeCamOperationCommand,
  setCamSetupCommand,
  toggleCamOperationSuppressedCommand,
  upsertCamToolCommand,
  upsertCamToolsBatchCommand,
  type CamOperation,
  type CamPostFlavor,
  type CamStockSetup,
  type CamTool,
  type ProjectDocument,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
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
import { loadCamFeature, type CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './camPanelTypes';

export type CamOpsDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly feature: CamFeatureModule | null;
  readonly setFeature: (m: CamFeatureModule) => void;
  readonly setupDraft: CamStockSetup | null;
  readonly setSetupDraft: Dispatch<SetStateAction<CamStockSetup | null>>;
  readonly finishingDraft: FinishingDraft | null;
  readonly setFinishingDraft: Dispatch<SetStateAction<FinishingDraft | null>>;
  readonly roughingDraft: RoughingDraft | null;
  readonly setRoughingDraft: Dispatch<SetStateAction<RoughingDraft | null>>;
  readonly drillingDraft: DrillingDraft | null;
  readonly setDrillingDraft: Dispatch<SetStateAction<DrillingDraft | null>>;
  readonly draft25d: Cam25dDraft | null;
  readonly setDraft25d: Dispatch<SetStateAction<Cam25dDraft | null>>;
  readonly draft4Axis: Cam4AxisDraft | null;
  readonly setDraft4Axis: Dispatch<SetStateAction<Cam4AxisDraft | null>>;
  readonly opResults: Readonly<Record<string, CamToolpathResult>>;
  readonly setOpResults: Dispatch<SetStateAction<Readonly<Record<string, CamToolpathResult>>>>;
  readonly setActiveToolId: (id: string) => void;
  readonly activeToolId: string;
  readonly setPanel: (kind: CamPanelKind) => void;
  readonly setBusy: (v: boolean) => void;
  readonly setProgressText: (t: string | null) => void;
  readonly result: CamToolpathResult | null;
  readonly setResult: (r: CamToolpathResult | null) => void;
  readonly rotaryResult: CamRotaryToolpathResult | null;
  readonly setRotaryResult: (r: CamRotaryToolpathResult | null) => void;
  readonly cylSimResult: CylinderSimulationResult | null;
  readonly setCylSimResult: (r: CylinderSimulationResult | null) => void;
  readonly setDrillResult: (r: DrillingToolpathResult | null) => void;
  readonly setSimResult: (r: StockSimulationResult | null) => void;
  readonly ncText: string | null;
  readonly setNcText: (s: string | null) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

function rebuildNcAsync(
  deps: CamOpsDeps,
  ensureLoaded: () => Promise<CamFeatureModule>,
  setupOverride?: CamStockSetup | null,
): void {
  void ensureLoaded().then((mod) => {
    const nc = mod.buildMultiOpGcodeForDoc({
      mod,
      runtime: deps.runtime,
      meshes: deps.meshes,
      setupDraft: setupOverride ?? deps.setupDraft,
      opResults: deps.opResults,
    });
    if (nc) deps.setNcText(nc);
  });
}

export function useCamOpManagementHandlers(
  deps: CamOpsDeps,
  ensureLoaded: () => Promise<CamFeatureModule>,
  openPanel: (k: CamPanelKind) => Promise<void>,
) {
  const { runtime, setupDraft, showToast } = deps;

  const onToggleOpSuppressed = useCallback(
    (opId: string) => {
      runtime.store.dispatch(toggleCamOperationSuppressedCommand(opId));
      rebuildNcAsync(deps, ensureLoaded);
    },
    [deps, ensureLoaded, runtime.store],
  );

  const onDeleteOp = useCallback(
    (opId: string) => {
      runtime.store.dispatch(removeCamOperationCommand(opId));
      rebuildNcAsync(deps, ensureLoaded);
    },
    [deps, ensureLoaded, runtime.store],
  );

  const onChangePostDialect = useCallback(
    (dialect: CamPostFlavor) => {
      const nextSetup = setupDraft ? { ...setupDraft, machine: dialect } : null;
      if (nextSetup) {
        deps.setSetupDraft(nextSetup);
        runtime.store.dispatch(setCamSetupCommand(nextSetup));
      }
      rebuildNcAsync(deps, ensureLoaded, nextSetup);
    },
    [deps, ensureLoaded, runtime.store, setupDraft],
  );

  const onExportNc = useCallback(() => {
    if (!deps.ncText) {
      void openPanel('finishing');
      return;
    }
    const base = (deps.doc.name || 'part').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
    const ncText = deps.ncText;
    const finish = (mod: CamFeatureModule) => {
      mod.downloadNcText(`${base}-cam.nc`, ncText);
      showToast(`Exported ${base}-cam.nc`);
    };
    if (deps.feature) finish(deps.feature);
    else void ensureLoaded().then(finish);
  }, [deps.doc.name, deps.feature, deps.ncText, ensureLoaded, openPanel, showToast]);

  const onShareNc = useCallback(() => {
    if (!deps.ncText) {
      void openPanel('finishing');
      return;
    }
    const base = (deps.doc.name || 'part').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
    const ncText = deps.ncText;
    const finish = (mod: CamFeatureModule) => {
      void mod.shareNcText(`${base}-cam.nc`, ncText).then(
        (toast) => {
          if (toast) showToast(toast);
        },
        () => {
          showToast('Share failed.', 'warn');
        },
      );
    };
    if (deps.feature) finish(deps.feature);
    else void ensureLoaded().then(finish);
  }, [deps.doc.name, deps.feature, deps.ncText, ensureLoaded, openPanel, showToast]);

  return { onToggleOpSuppressed, onDeleteOp, onChangePostDialect, onExportNc, onShareNc };
}

export function useCamSaveHandlers(deps: CamOpsDeps) {
  const { runtime, feature, setFeature, setupDraft, showToast } = deps;
  const ensureLoaded = useCallback(async () => {
    const mod = feature ?? (await loadCamFeature());
    if (!feature) setFeature(mod);
    return mod;
  }, [feature, setFeature]);

  const openPanel = useCallback(
    async (kind: CamPanelKind) => {
      const mod = await ensureLoaded();
      const data = mod.resolveCamProject(runtime.store.getDocument());
      deps.setSetupDraft((cur) => cur ?? data.setup);
      deps.setFinishingDraft((cur) => mod.resolveFinishingDraft(mod, data, cur));
      deps.setRoughingDraft((cur) => cur ?? mod.defaultRoughingDraft(mod));
      deps.setDrillingDraft((cur) => cur ?? mod.defaultDrillingDraft(mod));
      deps.setDraft25d((cur) => cur ?? mod.default25dDraft(mod));
      deps.setDraft4Axis((cur) => cur ?? mod.default4AxisDraft(mod, data.setup));
      deps.setPanel(kind);
    },
    [deps, ensureLoaded, runtime.store],
  );

  const onApplySetup = useCallback(() => {
    if (!setupDraft) return;
    runtime.store.dispatch(setCamSetupCommand(setupDraft));
    deps.setPanel('none');
    showToast('CAM Stock & WCS saved');
  }, [deps, runtime.store, setupDraft, showToast]);

  const onSaveTool = useCallback(
    (tool: CamTool) => {
      runtime.store.dispatch(upsertCamToolCommand(tool));
      deps.setFinishingDraft((cur) => (cur ? { ...cur, toolId: tool.id } : cur));
      deps.setDraft25d((cur) => (cur ? { ...cur, toolId: tool.id } : cur));
      deps.setActiveToolId(tool.id);
      deps.setPanel('none');
      showToast(`Saved tool T${String(tool.toolNumber)} ${tool.name}`);
    },
    [deps, runtime.store, showToast],
  );

  const onImportTools = useCallback(
    (tools: readonly CamTool[]) => {
      runtime.store.dispatch(upsertCamToolsBatchCommand(tools));
      showToast(`Updated ${String(tools.length)} tools in library`);
    },
    [runtime.store, showToast],
  );

  return { ensureLoaded, openPanel, onApplySetup, onSaveTool, onImportTools };
}

function useCamJobRunner(deps: CamOpsDeps, ensureLoaded: () => Promise<CamFeatureModule>) {
  const { showToast } = deps;
  return useCallback(
    async (
      fn: (mod: CamFeatureModule) => Promise<{
        readonly opId?: string;
        computed: CamToolpathResult;
        gcode: string;
        tool: { id: string };
      } | null>,
      msg: (n: number) => string,
    ) => {
      const mod = await ensureLoaded();
      deps.setBusy(true);
      deps.setProgressText('Computing toolpath…');
      try {
        const out = await fn(mod);
        if (!out) return;
        deps.setResult(out.computed);
        if (out.opId) deps.setOpResults((cur) => ({ ...cur, [out.opId as string]: out.computed }));
        deps.setActiveToolId(out.tool.id);
        deps.setSimResult(null);
        deps.setNcText(out.gcode);
        showToast(msg(out.computed.segments.length));
      } catch (err) {
        if (!isComputeJobCancelledError(err)) {
          showToast(err instanceof Error ? err.message : 'CAM failed', 'warn');
        }
      } finally {
        deps.setBusy(false);
        deps.setProgressText(null);
      }
    },
    [deps, ensureLoaded, showToast],
  );
}

type RunJobFn = (
  fn: (mod: CamFeatureModule) => Promise<{
    readonly opId?: string;
    computed: CamToolpathResult;
    gcode: string;
    tool: { id: string };
  } | null>,
  msg: (n: number) => string,
) => Promise<void>;

function dispatchRecalcOp(
  op: CamOperation,
  deps: CamOpsDeps,
  runJob: RunJobFn,
  fns: {
    readonly onGenerateDrilling: () => Promise<void>;
    readonly onGenerateRoughing: () => Promise<void>;
    readonly onGenerateFinishing: () => Promise<void>;
  },
): void {
  if (
    op.kind === 'facing' ||
    op.kind === 'contour-2d' ||
    op.kind === 'pocket-2d' ||
    op.kind === 'adaptive-2d' ||
    op.kind === 'rest-2d' ||
    op.kind === 'chamfer-2d' ||
    op.kind === 'engrave' ||
    op.kind === 'v-carve' ||
    op.kind === 'pcb-isolation' ||
    op.kind === 'custom-gcode'
  ) {
    const opKind = op.kind;
    const sketchId = op.targetSketchIds?.[0] ?? '';
    const nextDraft = (cur: Cam25dDraft | null, fallback: Cam25dDraft): Cam25dDraft => ({
      ...(cur ?? fallback),
      kind: opKind,
      toolId: op.toolId,
      targetSketchId: sketchId,
      ...(op.cutDepthMm !== undefined ? { cutDepthMm: op.cutDepthMm } : {}),
      stepdownMm: op.stepdownMm,
      stepoverMm: op.stepoverMm,
    });
    deps.setDraft25d((cur) => (cur ? nextDraft(cur, cur) : cur));
    void runJob(
      (mod) =>
        mod.run25dJob({
          mod,
          runtime: deps.runtime,
          meshes: deps.meshes,
          setupDraft: deps.setupDraft,
          draft25d: nextDraft(deps.draft25d, mod.default25dDraft(mod)),
          opResults: deps.opResults,
          onProgress: deps.setProgressText,
        }),
      (n) => `Recalculated ${op.name} (${String(n)} segs)`,
    );
    return;
  }
  if (op.kind === 'drilling') void fns.onGenerateDrilling();
  else if (op.kind === 'pocket-roughing' || op.kind === 'contour-3d' || op.kind === '3d-relief') {
    void fns.onGenerateRoughing();
  } else void fns.onGenerateFinishing();
}

function useCam25dAction(deps: CamOpsDeps, runJob: RunJobFn) {
  return useCallback(
    () =>
      runJob(
        (mod) =>
          mod.run25dJob({
            mod,
            runtime: deps.runtime,
            meshes: deps.meshes,
            setupDraft: deps.setupDraft,
            draft25d: deps.draft25d ?? mod.default25dDraft(mod),
            opResults: deps.opResults,
            onProgress: deps.setProgressText,
          }),
        (n) => `Generated ${String(n)} 2.5D segments`,
      ),
    [
      deps.draft25d,
      deps.meshes,
      deps.opResults,
      deps.runtime,
      deps.setProgressText,
      deps.setupDraft,
      runJob,
    ],
  );
}

function useCamFinishingAction(deps: CamOpsDeps, runJob: RunJobFn) {
  const { runtime, setupDraft, finishingDraft } = deps;
  return useCallback(
    () =>
      runJob(
        async (mod) => {
          const out = await mod.runFinishingJob({
            mod,
            runtime,
            doc: deps.doc,
            meshes: deps.meshes,
            setupDraft,
            finishingDraft,
            opResults: deps.opResults,
            onProgress: deps.setProgressText,
          });
          return out ? { opId: 'op-finishing-1', ...out } : null;
        },
        (n) => `Generated ${String(n)} finishing segments`,
      ),
    [
      deps.doc,
      deps.meshes,
      deps.opResults,
      deps.setProgressText,
      finishingDraft,
      runJob,
      runtime,
      setupDraft,
    ],
  );
}

export function useCamRunHandlers(deps: CamOpsDeps, ensureLoaded: () => Promise<CamFeatureModule>) {
  const { runtime, setupDraft } = deps;
  const runJob = useCamJobRunner(deps, ensureLoaded);
  const onGenerate25d = useCam25dAction(deps, runJob);
  const onGenerateFinishing = useCamFinishingAction(deps, runJob);

  const onGenerateRoughing = useCallback(
    () =>
      runJob(
        async (mod) => {
          const draft = deps.roughingDraft ?? mod.defaultRoughingDraft(mod);
          const runner = mod.shouldUseCam3dReliefEngine(draft)
            ? mod.runCam3dReliefOrZLevelJob
            : mod.runRoughingJob;
          const out = await runner({
            mod,
            runtime,
            meshes: deps.meshes,
            setupDraft,
            roughingDraft: draft,
            opResults: deps.opResults,
          });
          const opId = draft.kind === '3d-relief' ? 'op-3d-relief-1' : 'op-roughing-1';
          return out ? { opId, ...out } : null;
        },
        (n) => `Generated ${String(n)} roughing segments`,
      ),
    [deps.meshes, deps.opResults, deps.roughingDraft, runJob, runtime, setupDraft],
  );

  const onGenerateDrilling = useCallback(
    () =>
      runJob(
        async (mod) => {
          const out = await mod.runDrillingJob({
            mod,
            runtime,
            doc: deps.doc,
            meshes: deps.meshes,
            setupDraft,
            drillingDraft: deps.drillingDraft ?? mod.defaultDrillingDraft(mod),
            opResults: deps.opResults,
          });
          if (out) deps.setDrillResult(out.computed);
          return out ? { opId: 'op-drilling-1', ...out } : null;
        },
        (n) => `Generated ${String(n)} drill segments`,
      ),
    [deps, runJob, runtime, setupDraft],
  );
  const onRecalcOp = (op: CamOperation) => {
    dispatchRecalcOp(op, deps, runJob, {
      onGenerateDrilling,
      onGenerateRoughing,
      onGenerateFinishing,
    });
  };
  return { onGenerateFinishing, onGenerateRoughing, onGenerateDrilling, onGenerate25d, onRecalcOp };
}

/** Ephemeral UI drafts and latest results held while CAM Mode is open. */
export function useCamDrafts() {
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
