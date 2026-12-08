import { useCallback, type Dispatch, type SetStateAction } from 'react';
import {
  addCamOperationCommand,
  setCamSetupCommand,
  updateCamOperationCommand,
  upsertCamToolCommand,
  type CamStockSetup,
  type CamTool,
  type ProjectDocument,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import type { LeftRailPartAction } from '@3da/ui';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CamToolpathResult, FinishingDraft, FinishingToolpathInput } from './camFeature';
import { loadCamFeature, type CamFeatureModule } from './camLoader';
import type { CamPanelKind } from './CamPanelsChrome';

export function downloadNcText(filename: string, text: string): void {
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

export function toIndexedMeshes(meshes: readonly BodyMeshView[]) {
  return meshes.map((m) => ({ positions: m.mesh.positionsMm, indices: m.mesh.indices }));
}

export function buildCamRailActions(deps: {
  readonly panel: CamPanelKind;
  readonly hasNc: boolean;
  readonly onOpenSetup: () => void;
  readonly onOpenTools: () => void;
  readonly onOpenFinishing: () => void;
  readonly onPost: () => void;
}): readonly LeftRailPartAction[] {
  return [
    {
      id: 'setup',
      testId: 'rail-cam-setup',
      label: 'Setup',
      tooltipLabel: 'Stock & WCS Setup',
      icon: 'cube',
      shortcut: 'W',
      disabledReason: '',
      enabled: true,
      active: deps.panel === 'setup',
      onTap: deps.onOpenSetup,
    },
    {
      id: 'tools',
      testId: 'rail-cam-tools',
      label: 'Tools',
      tooltipLabel: 'Tool Library',
      icon: 'settings',
      shortcut: 'T',
      disabledReason: '',
      enabled: true,
      active: deps.panel === 'tools',
      onTap: deps.onOpenTools,
    },
    {
      id: 'finishing',
      testId: 'rail-cam-finishing',
      label: 'Finishing',
      tooltipLabel: '3D Finishing Toolpath',
      icon: 'layers',
      shortcut: 'F',
      disabledReason: '',
      enabled: true,
      active: deps.panel === 'finishing',
      onTap: deps.onOpenFinishing,
    },
    {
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
    },
  ];
}

export function resolveFinishingDraft(
  mod: CamFeatureModule,
  data: ReturnType<CamFeatureModule['resolveCamProject']>,
  cur?: FinishingDraft | null,
): FinishingDraft {
  if (cur) return cur;
  const op = data.operations[0] ?? mod.DEFAULT_FINISHING_OP;
  return {
    kind: op.kind === 'waterline-finishing' ? 'waterline-finishing' : 'parallel-finishing',
    toolId: op.toolId,
    stepoverMm: op.stepoverMm,
    stepdownMm: op.stepdownMm,
    stockToLeaveMm: op.stockToLeaveMm,
    angleDeg: op.angleDeg ?? 0,
  };
}

async function executeFinishingWorker(
  mod: CamFeatureModule,
  runtime: AppRuntime,
  jobInput: FinishingToolpathInput,
  kind: FinishingDraft['kind'],
  onProgress: (text: string) => void,
): Promise<CamToolpathResult> {
  if (typeof Worker === 'undefined') {
    return mod.runCamFinishingComputeJob(jobInput, {
      id: 1,
      jobKind: mod.CAM_FINISHING_JOB_KIND,
      isCancelled: () => false,
      onProgress: () => undefined,
    });
  }
  if (!runtime.compute.hasWorker(mod.CAM_FINISHING_JOB_KIND)) {
    runtime.compute.registerWorker(mod.CAM_FINISHING_JOB_KIND, mod.createCamComputeWorker);
  }
  const handle = runtime.compute.submit<FinishingToolpathInput, CamToolpathResult>({
    kind: mod.CAM_FINISHING_JOB_KIND,
    key: `finishing:${kind}`,
    lane: 'job',
    input: jobInput,
    onProgress: (p) => {
      if (p.total > 0) onProgress(`Pass ${String(p.done)}/${String(p.total)}`);
    },
  });
  return handle.promise;
}

export async function runAndPersistFinishing(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly finishingDraft: FinishingDraft | null;
  readonly onProgress: (text: string) => void;
}) {
  const { mod, runtime, doc, meshes } = args;
  const data = mod.resolveCamProject(runtime.store.getDocument());
  const setup = args.setupDraft ?? data.setup;
  const draft = resolveFinishingDraft(mod, data, args.finishingDraft);
  const tool =
    data.tools.find((t: CamTool) => t.id === draft.toolId) ??
    data.tools[0] ??
    mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const idxMeshes = toIndexedMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const computed = await executeFinishingWorker(
    mod,
    runtime,
    {
      kind: draft.kind,
      meshes: idxMeshes,
      stock,
      tool,
      stepoverMm: draft.stepoverMm,
      stepdownMm: draft.stepdownMm,
      stockToLeaveMm: draft.stockToLeaveMm,
      angleDeg: draft.angleDeg,
      safeZMm: setup.safeZMm,
    },
    draft.kind,
    args.onProgress,
  );
  const existingOp = doc.cam?.operations[0];
  const opPayload = {
    id: existingOp?.id ?? 'op-finishing-1',
    name: draft.kind === 'waterline-finishing' ? '3D Waterline Finishing' : '3D Parallel Finishing',
    suppressed: false,
    kind: draft.kind,
    toolId: tool.id,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    climb: true,
    rampLeadIn: false,
    angleDeg: draft.angleDeg,
  };
  runtime.store.dispatch(
    existingOp
      ? updateCamOperationCommand(existingOp.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  const gcode = mod.generateCamGcode({
    setup,
    tool,
    operation: opPayload,
    stock,
    segments: computed.segments,
  });
  return { computed, gcode };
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
  readonly setPanel: (kind: CamPanelKind) => void;
  readonly setBusy: (v: boolean) => void;
  readonly setProgressText: (t: string | null) => void;
  readonly setResult: (r: CamToolpathResult | null) => void;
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
      deps.setPanel('none');
      showToast(`Saved tool T${String(tool.toolNumber)} ${tool.name}`);
    },
    [deps, runtime.store, showToast],
  );

  return { ensureLoaded, openPanel, onApplySetup, onSaveTool };
}

export function useCamRunHandlers(
  deps: CamOpsDeps,
  ensureLoaded: () => Promise<CamFeatureModule>,
  openPanel: (k: CamPanelKind) => Promise<void>,
) {
  const { runtime, setupDraft, finishingDraft, showToast } = deps;
  const onGenerateFinishing = useCallback(async () => {
    const mod = await ensureLoaded();
    deps.setBusy(true);
    deps.setProgressText('Computing 3D toolpath…');
    try {
      const out = await runAndPersistFinishing({
        mod,
        runtime,
        doc: deps.doc,
        meshes: deps.meshes,
        setupDraft,
        finishingDraft,
        onProgress: deps.setProgressText,
      });
      if (!out) return;
      deps.setResult(out.computed);
      deps.setNcText(out.gcode);
      showToast(`Generated ${String(out.computed.segments.length)} CAM segments`);
    } catch (err) {
      if (!isComputeJobCancelledError(err)) {
        showToast(err instanceof Error ? err.message : 'CAM toolpath failed', 'warn');
      }
    } finally {
      deps.setBusy(false);
      deps.setProgressText(null);
    }
  }, [deps, ensureLoaded, finishingDraft, runtime, setupDraft, showToast]);

  const onExportNc = useCallback(() => {
    if (!deps.ncText) {
      void openPanel('finishing');
      return;
    }
    const base = (deps.doc.name || 'part').replace(/[^a-z0-9_-]+/gi, '_').toLowerCase();
    downloadNcText(`${base}-finishing.nc`, deps.ncText);
    showToast(`Exported ${base}-finishing.nc`);
  }, [deps.doc.name, deps.ncText, openPanel, showToast]);

  return { onGenerateFinishing, onExportNc };
}
