import { useCallback, type Dispatch, type SetStateAction } from 'react';
import {
  isFeatureEnabled,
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
import type { LeftRailPartAction } from '@3da/ui';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam25dDraft,
  CamToolpathResult,
  DrillingDraft,
  DrillingToolpathResult,
  FinishingDraft,
  RoughingDraft,
  StockSimulationResult,
} from './camFeature';
import {
  buildMultiOpGcodeForDoc,
  default25dDraft,
  defaultDrillingDraft,
  defaultRoughingDraft,
  resolveFinishingDraft,
  run25dJob,
  runDrillingJob,
  runFinishingJob,
  runRoughingJob,
} from './camJobRunners';
import { runCam3dReliefOrZLevelJob, shouldUseCam3dReliefEngine } from './camV2Runners';
import { loadCamFeature, type CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './CamPanelsChrome';

function downloadNcText(filename: string, text: string): void {
  if (typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(href);
  }, 1000);
}

const RAIL_SPECS = [
  {
    id: 'setup' as const,
    label: 'Setup',
    tip: 'Stock & WCS Setup',
    icon: 'cube' as const,
    key: 'W',
  },
  {
    id: 'tools' as const,
    label: 'Tools',
    tip: 'Tool Library',
    icon: 'settings' as const,
    key: 'T',
  },
  {
    id: 'ops25d' as const,
    label: '2.5D',
    tip: '2.5D Operations',
    icon: 'rect' as const,
    key: '2',
    v1Only: true,
  },
  {
    id: 'roughing' as const,
    label: 'Roughing',
    tip: '3D Pocket Roughing & Contour',
    icon: 'boolean' as const,
    key: 'R',
  },
  {
    id: 'finishing' as const,
    label: 'Finishing',
    tip: '3D Finishing Toolpath',
    icon: 'layers' as const,
    key: 'F',
  },
  {
    id: 'drilling' as const,
    label: 'Drilling',
    tip: '3D Drilling (G81/G83)',
    icon: 'hole' as const,
    key: 'D',
  },
  {
    id: 'simulate' as const,
    label: 'Simulate',
    tip: '3D Material-Removal Simulation',
    icon: 'eye' as const,
    key: 'M',
  },
  {
    id: 'ops' as const,
    label: 'Ops',
    tip: 'Operations Manager',
    icon: 'features' as const,
    key: 'O',
    v1Only: true,
  },
];

export function buildCamRailActions(deps: {
  readonly panel: CamPanelKind;
  readonly hasNc: boolean;
  readonly hasToolpath: boolean;
  readonly hasOps: boolean;
  readonly onOpenPanel: (kind: CamPanelKind) => void;
  readonly onPost: () => void;
}): readonly LeftRailPartAction[] {
  const v1 = isFeatureEnabled('camV1');
  const specs = RAIL_SPECS.filter((s) => !('v1Only' in s && s.v1Only) || v1);
  const items: LeftRailPartAction[] = specs.map((s) => {
    const enabled = s.id !== 'simulate' || deps.hasToolpath;
    return {
      id: s.id,
      testId: `rail-cam-${s.id}`,
      label: s.label,
      tooltipLabel: s.tip,
      icon: s.icon,
      shortcut: s.key,
      disabledReason: enabled ? '' : 'Generate a toolpath first',
      enabled,
      active: deps.panel === s.id,
      onTap: () => {
        deps.onOpenPanel(s.id);
      },
    };
  });
  const postEnabled = deps.hasNc || (v1 && deps.hasOps);
  items.push({
    id: 'post',
    testId: 'rail-cam-post',
    label: 'Post .nc',
    tooltipLabel: v1 ? 'Post & Export .nc' : 'Export .nc G-code',
    icon: 'folder',
    shortcut: 'P',
    disabledReason: 'Generate a toolpath first',
    enabled: postEnabled,
    active: deps.panel === 'post',
    onTap: () => {
      if (v1) deps.onOpenPanel('post');
      else deps.onPost();
    },
  });
  return items;
}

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
  readonly opResults: Readonly<Record<string, CamToolpathResult>>;
  readonly setOpResults: Dispatch<SetStateAction<Readonly<Record<string, CamToolpathResult>>>>;
  readonly setActiveToolId: (id: string) => void;
  readonly activeToolId: string;
  readonly setPanel: (kind: CamPanelKind) => void;
  readonly setBusy: (v: boolean) => void;
  readonly setProgressText: (t: string | null) => void;
  readonly result: CamToolpathResult | null;
  readonly setResult: (r: CamToolpathResult | null) => void;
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
    const nc = buildMultiOpGcodeForDoc({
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
    downloadNcText(`${base}-cam.nc`, deps.ncText);
    showToast(`Exported ${base}-cam.nc`);
  }, [deps.doc.name, deps.ncText, openPanel, showToast]);

  return { onToggleOpSuppressed, onDeleteOp, onChangePostDialect, onExportNc };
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
      deps.setFinishingDraft((cur) => resolveFinishingDraft(mod, data, cur));
      deps.setRoughingDraft((cur) => cur ?? defaultRoughingDraft(mod));
      deps.setDrillingDraft((cur) => cur ?? defaultDrillingDraft(mod));
      deps.setDraft25d((cur) => cur ?? default25dDraft(mod));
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
    op.kind === 'custom-gcode'
  ) {
    const opKind = op.kind;
    deps.setDraft25d((cur) => (cur ? { ...cur, kind: opKind, toolId: op.toolId } : cur));
    void runJob(
      (mod) =>
        run25dJob({
          mod,
          runtime: deps.runtime,
          meshes: deps.meshes,
          setupDraft: deps.setupDraft,
          draft25d: { ...(deps.draft25d ?? default25dDraft(mod)), kind: opKind, toolId: op.toolId },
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
          run25dJob({
            mod,
            runtime: deps.runtime,
            meshes: deps.meshes,
            setupDraft: deps.setupDraft,
            draft25d: deps.draft25d ?? default25dDraft(mod),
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

export function useCamRunHandlers(deps: CamOpsDeps, ensureLoaded: () => Promise<CamFeatureModule>) {
  const { runtime, setupDraft, finishingDraft } = deps;
  const runJob = useCamJobRunner(deps, ensureLoaded);
  const onGenerate25d = useCam25dAction(deps, runJob);

  const onGenerateFinishing = useCallback(
    () =>
      runJob(
        async (mod) => {
          const out = await runFinishingJob({
            mod,
            runtime,
            doc: deps.doc,
            meshes: deps.meshes,
            setupDraft,
            finishingDraft,
            onProgress: deps.setProgressText,
          });
          return out ? { opId: deps.doc.cam?.operations[0]?.id ?? 'op-finishing-1', ...out } : null;
        },
        (n) => `Generated ${String(n)} finishing segments`,
      ),
    [deps.doc, deps.meshes, deps.setProgressText, finishingDraft, runJob, runtime, setupDraft],
  );

  const onGenerateRoughing = useCallback(
    () =>
      runJob(
        async (mod) => {
          const draft = deps.roughingDraft ?? defaultRoughingDraft(mod);
          const runner = shouldUseCam3dReliefEngine(draft)
            ? runCam3dReliefOrZLevelJob
            : runRoughingJob;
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
          const out = await runDrillingJob({
            mod,
            runtime,
            doc: deps.doc,
            meshes: deps.meshes,
            setupDraft,
            drillingDraft: deps.drillingDraft ?? defaultDrillingDraft(mod),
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
