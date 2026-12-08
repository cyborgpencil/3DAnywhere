import {
  addCamOperationCommand,
  updateCamOperationCommand,
  type CamStockSetup,
  type ProjectDocument,
} from '@3da/core';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  CamDrillHole,
  CamToolpathResult,
  DrillingDraft,
  FinishingDraft,
  FinishingToolpathInput,
  RoughingDraft,
  RoughingToolpathInput,
  StockSimulationInput,
  StockSimulationResult,
} from './camFeature';
import type { CamFeatureModule } from './camLoader';

export function toIndexedMeshes(meshes: readonly BodyMeshView[]) {
  return meshes.map((m) => ({ positions: m.mesh.positionsMm, indices: m.mesh.indices }));
}

function toWorkerMeshes(meshes: readonly BodyMeshView[]) {
  // Clone typed arrays so JobManager transferables never detach retained React/scene mesh buffers.
  return meshes.map((m) => ({
    positions: new Float32Array(m.mesh.positionsMm),
    indices: new Uint32Array(m.mesh.indices),
  }));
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

export function defaultRoughingDraft(mod: CamFeatureModule): RoughingDraft {
  return {
    kind: 'pocket-roughing',
    toolId: mod.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
    stepoverMm: 2.5,
    stepdownMm: 2.5,
    stockToLeaveMm: 0.3,
    climb: true,
    rampLeadIn: true,
  };
}

export function defaultDrillingDraft(mod: CamFeatureModule): DrillingDraft {
  const drill = mod.DEFAULT_CAM_TOOLS.find((t) => t.kind === 'drill') ?? mod.DEFAULT_CAM_TOOLS[0];
  return {
    toolId: drill?.id ?? 'tool-drill-3',
    cycleMode: 'peck',
    peckDepthMm: 3,
    customXMm: 0,
    customYMm: 0,
    customDepthMm: 8,
  };
}

async function runWorkerOrFallback<TIn, TOut>(
  mod: CamFeatureModule,
  runtime: AppRuntime,
  kind: string,
  key: string,
  input: TIn,
  fallback: (inp: TIn) => Promise<TOut>,
  onProgress?: (text: string) => void,
): Promise<TOut> {
  if (typeof Worker === 'undefined') return fallback(input);
  if (!runtime.compute.hasWorker(kind)) {
    runtime.compute.registerWorker(kind, mod.createCamComputeWorker);
  }
  const handle = runtime.compute.submit<TIn, TOut>({
    kind,
    key,
    lane: 'job',
    input,
    onProgress: (p) => {
      if (onProgress && p.total > 0) onProgress(`Pass ${String(p.done)}/${String(p.total)}`);
    },
  });
  return handle.promise;
}

const syncCtx = (kind: string) => ({
  id: 1,
  jobKind: kind,
  isCancelled: () => false,
  onProgress: () => undefined,
});

export async function runFinishingJob(args: {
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
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const computed = await runWorkerOrFallback<FinishingToolpathInput, CamToolpathResult>(
    mod,
    runtime,
    mod.CAM_FINISHING_JOB_KIND,
    `finishing:${draft.kind}`,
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
    (i) => mod.runCamFinishingComputeJob(i, syncCtx(mod.CAM_FINISHING_JOB_KIND)),
    args.onProgress,
  );
  const opPayload = {
    id: doc.cam?.operations[0]?.id ?? 'op-finishing-1',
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
    doc.cam?.operations[0]
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  const gcode = mod.generateCamGcode({
    setup,
    tool,
    operation: opPayload,
    stock,
    segments: computed.segments,
  });
  return { computed, gcode, tool };
}

export async function runRoughingJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly roughingDraft: RoughingDraft;
}) {
  const { mod, runtime, meshes, roughingDraft: draft } = args;
  const data = mod.resolveCamProject(runtime.store.getDocument());
  const setup = args.setupDraft ?? data.setup;
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const jobKind =
    draft.kind === 'contour-3d' ? mod.CAM_CONTOUR_JOB_KIND : mod.CAM_ROUGHING_JOB_KIND;
  const computed = await runWorkerOrFallback<RoughingToolpathInput, CamToolpathResult>(
    mod,
    runtime,
    jobKind,
    `roughing:${draft.kind}`,
    {
      meshes: idxMeshes,
      stock,
      tool,
      stepoverMm: draft.stepoverMm,
      stepdownMm: draft.stepdownMm,
      stockToLeaveMm: draft.stockToLeaveMm,
      climb: draft.climb,
      rampLeadIn: draft.rampLeadIn,
      safeZMm: setup.safeZMm,
    },
    (i) =>
      draft.kind === 'contour-3d'
        ? mod.runCamContourComputeJob(i, syncCtx(jobKind))
        : mod.runCamRoughingComputeJob(i, syncCtx(jobKind)),
  );
  const opPayload = {
    id: 'op-roughing-1',
    name: draft.kind === 'contour-3d' ? '3D Contour' : '3D Pocket Roughing',
    suppressed: false,
    kind: draft.kind,
    toolId: tool.id,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    climb: draft.climb,
    rampLeadIn: draft.rampLeadIn,
  };
  const gcode = mod.generateCamGcode({
    setup,
    tool,
    operation: opPayload,
    stock,
    segments: computed.segments,
  });
  return { computed, gcode, tool };
}

export async function runDrillingJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly drillingDraft: DrillingDraft;
}) {
  const { mod, runtime, doc, meshes, drillingDraft: draft } = args;
  const data = mod.resolveCamProject(runtime.store.getDocument());
  const setup = args.setupDraft ?? data.setup;
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const detected = mod.detectPartHoles(doc, Math.max(1, stock.max.z - stock.min.z));
  const holes: CamDrillHole[] =
    detected.length > 0
      ? detected
      : [
          {
            id: 'hole-manual-1',
            x: draft.customXMm,
            y: draft.customYMm,
            diameterMm: tool.diameterMm,
            depthMm: draft.customDepthMm,
          },
        ];
  const peck = draft.cycleMode === 'peck' ? draft.peckDepthMm : 0;
  const computed = await runWorkerOrFallback(
    mod,
    runtime,
    mod.CAM_DRILLING_JOB_KIND,
    'drilling',
    { stock, tool, holes, peckDepthMm: peck, safeZMm: setup.safeZMm },
    (i) => mod.runCamDrillingComputeJob(i, syncCtx(mod.CAM_DRILLING_JOB_KIND)),
  );
  const opPayload = {
    id: 'op-drilling-1',
    name: '3D Drilling',
    suppressed: false,
    kind: 'drilling' as const,
    toolId: tool.id,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: tool.diameterMm,
    stepdownMm: Math.max(1, peck || draft.customDepthMm),
    stockToLeaveMm: 0,
    climb: true,
    rampLeadIn: false,
    peckDepthMm: peck,
  };
  const gcode = mod.generateCamGcode({
    setup,
    tool,
    operation: opPayload,
    stock,
    segments: computed.segments,
    drillCycles: computed.cycles,
  });
  return { computed, gcode, tool };
}

export async function runStockSimJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly toolId: string;
  readonly segments: readonly CamToolpathResult['segments'][number][];
  readonly progress01: number;
}): Promise<StockSimulationResult | null> {
  const { mod, runtime, meshes } = args;
  const data = mod.resolveCamProject(runtime.store.getDocument());
  const setup = args.setupDraft ?? data.setup;
  const tool =
    data.tools.find((t) => t.id === args.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool || args.segments.length === 0) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  return runWorkerOrFallback<StockSimulationInput, StockSimulationResult>(
    mod,
    runtime,
    mod.CAM_SIMULATE_JOB_KIND,
    `sim:${String(Math.round(args.progress01 * 100))}`,
    {
      stock,
      meshes: idxMeshes,
      tool,
      segments: args.segments,
      progress01: args.progress01,
      gridSize: 48,
    },
    (i) => mod.runCamSimulateComputeJob(i, syncCtx(mod.CAM_SIMULATE_JOB_KIND)),
  );
}
