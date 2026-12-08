import { useCallback, type Dispatch, type SetStateAction } from 'react';
import {
  setCamSetupCommand,
  upsertCamToolCommand,
  type CamStockSetup,
  type CamTool,
  type ProjectDocument,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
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
import {
  defaultDrillingDraft,
  defaultRoughingDraft,
  resolveFinishingDraft,
  runDrillingJob,
  runFinishingJob,
  runRoughingJob,
} from './camJobRunners';
import { loadCamFeature, type CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './CamPanelsChrome';

export {
  defaultDrillingDraft,
  defaultRoughingDraft,
  resolveFinishingDraft,
  runStockSimJob,
  toIndexedMeshes,
} from './camJobRunners';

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
];

export function buildCamRailActions(deps: {
  readonly panel: CamPanelKind;
  readonly hasNc: boolean;
  readonly hasToolpath: boolean;
  readonly onOpenPanel: (kind: CamPanelKind) => void;
  readonly onPost: () => void;
}): readonly LeftRailPartAction[] {
  const items: LeftRailPartAction[] = RAIL_SPECS.map((s) => {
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
  items.push({
    id: 'post',
    testId: 'rail-cam-post',
    label: 'Post .nc',
    tooltipLabel: 'Export .nc G-code',
    icon: 'folder',
    shortcut: 'P',
    disabledReason: 'Generate a toolpath first',
    enabled: deps.hasNc,
    active: false,
    onTap: deps.onPost,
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
      deps.setActiveToolId(tool.id);
      deps.setPanel('none');
      showToast(`Saved tool T${String(tool.toolNumber)} ${tool.name}`);
    },
    [deps, runtime.store, showToast],
  );

  return { ensureLoaded, openPanel, onApplySetup, onSaveTool };
}

function useCamJobRunner(deps: CamOpsDeps, ensureLoaded: () => Promise<CamFeatureModule>) {
  const { showToast } = deps;
  return useCallback(
    async (
      fn: (
        mod: CamFeatureModule,
      ) => Promise<{ computed: CamToolpathResult; gcode: string; tool: { id: string } } | null>,
      msg: (n: number) => string,
    ) => {
      const mod = await ensureLoaded();
      deps.setBusy(true);
      deps.setProgressText('Computing toolpath…');
      try {
        const out = await fn(mod);
        if (!out) return;
        deps.setResult(out.computed);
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

export function useCamRunHandlers(
  deps: CamOpsDeps,
  ensureLoaded: () => Promise<CamFeatureModule>,
  openPanel: (k: CamPanelKind) => Promise<void>,
) {
  const { runtime, setupDraft, finishingDraft, showToast } = deps;
  const runJob = useCamJobRunner(deps, ensureLoaded);

  const onGenerateFinishing = useCallback(
    () =>
      runJob(
        (mod) =>
          runFinishingJob({
            mod,
            runtime,
            doc: deps.doc,
            meshes: deps.meshes,
            setupDraft,
            finishingDraft,
            onProgress: deps.setProgressText,
          }),
        (n) => `Generated ${String(n)} finishing segments`,
      ),
    [deps.doc, deps.meshes, deps.setProgressText, finishingDraft, runJob, runtime, setupDraft],
  );

  const onGenerateRoughing = useCallback(
    () =>
      runJob(
        (mod) =>
          runRoughingJob({
            mod,
            runtime,
            meshes: deps.meshes,
            setupDraft,
            roughingDraft: deps.roughingDraft ?? defaultRoughingDraft(mod),
          }),
        (n) => `Generated ${String(n)} roughing segments`,
      ),
    [deps.meshes, deps.roughingDraft, runJob, runtime, setupDraft],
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
          return out;
        },
        (n) => `Generated ${String(n)} drill segments`,
      ),
    [deps, runJob, runtime, setupDraft],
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

  return { onGenerateFinishing, onGenerateRoughing, onGenerateDrilling, onExportNc };
}
