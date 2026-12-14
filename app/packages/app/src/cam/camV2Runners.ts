import {
  addCamOperationCommand,
  isFeatureEnabled,
  updateCamOperationCommand,
  type CamStockSetup,
} from '@3da/core';
import { isComputeJobCancelledError, type ComputeWorkerLike } from '@3da/compute';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam3dReliefInput,
  CamToolpathResult,
  RoughingDraft,
  StockSimulationInput,
  StockSimulationResult,
} from './camFeature';
import { buildMultiOpGcodeForDoc, runCamWorkerJob, toWorkerMeshes } from './camJobRunners';
import type { CamFeatureModule } from './camLoader';

/** Checks if `camRoughingJob` should run via the `CAM-3D-A` BVH Relief / Z-level Island engine. */
export function shouldUseCam3dReliefEngine(draft: RoughingDraft): boolean {
  if (!isFeatureEnabled('camV2')) return false;
  if (draft.kind === '3d-relief') return true;
  return draft.kind === 'pocket-roughing' && (draft.roughingStrategy ?? 'z-level') === 'z-level';
}

function buildReliefOpPayload(args: {
  readonly draft: RoughingDraft;
  readonly toolId: string;
  readonly targetBodyIds: readonly string[];
  readonly geometryHash: string;
}) {
  const { draft, toolId, targetBodyIds, geometryHash } = args;
  return {
    id: draft.kind === '3d-relief' ? 'op-3d-relief-1' : 'op-roughing-1',
    name: draft.kind === '3d-relief' ? '3D Relief' : '3D Z-Level Roughing',
    suppressed: false,
    kind: draft.kind,
    toolId,
    targetBodyIds,
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    climb: draft.climb,
    rampLeadIn: draft.rampLeadIn,
    roughingStrategy: draft.roughingStrategy,
    reliefMaxDepthMm: draft.reliefMaxDepthMm,
    geometryHash,
  };
}

/** Runs 3D Relief or Z-level Roughing with Clipper2 islands inside `camEngine.worker.ts`. */
export async function runCam3dReliefOrZLevelJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly roughingDraft: RoughingDraft;
  readonly opResults?: Readonly<Record<string, CamToolpathResult>> | undefined;
}) {
  const { mod, runtime, meshes, roughingDraft: draft } = args;
  const doc = runtime.store.getDocument();
  const data = mod.resolveCamProject(doc);
  const setup = args.setupDraft ?? data.setup;
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const reliefKind = draft.kind === '3d-relief' ? '3d-relief' : 'z-level-roughing';
  const skLoops = mod.extractSketchLoops2d(doc);
  const boundaryLoops2d =
    reliefKind === '3d-relief' && skLoops.regions.length > 0
      ? skLoops.regions.map((r) => r.outer)
      : undefined;

  const jobInput: Cam3dReliefInput = {
    kind: reliefKind,
    meshes: idxMeshes,
    stock,
    tool,
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    maxDepthMm: draft.reliefMaxDepthMm,
    safeZMm: setup.safeZMm,
    boundaryLoops2d,
  };
  const computed = await runCamWorkerJob<CamToolpathResult>(
    mod,
    runtime,
    mod.CAM_3D_RELIEF_JOB_KIND,
    `relief:${reliefKind}`,
    jobInput,
  );
  const opPayload = buildReliefOpPayload({
    draft,
    toolId: tool.id,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    geometryHash: mod.computeCamGeometryHash(doc, setup),
  });
  const existing = data.operations.find((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existing
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  const gcode = args.opResults
    ? buildMultiOpGcodeForDoc({
        mod,
        runtime,
        meshes,
        setupDraft: setup,
        opResults: args.opResults,
        latestResult: { opId: opPayload.id, computed },
      })
    : mod.generateCamGcode({
        setup,
        tool,
        operation: opPayload,
        stock,
        segments: computed.segments,
      });
  return { computed, gcode, tool };
}

export function canAttemptCamSimGpuWorker(
  scope: { readonly Worker?: unknown; readonly OffscreenCanvas?: unknown } = globalThis,
): boolean {
  return (
    isFeatureEnabled('camSimWorker') &&
    typeof scope.Worker !== 'undefined' &&
    typeof scope.OffscreenCanvas === 'function'
  );
}

async function runCustomCamWorkerJob<TOut>(
  runtime: AppRuntime,
  kind: string,
  factory: () => ComputeWorkerLike,
  key: string,
  input: unknown,
): Promise<TOut> {
  if (!runtime.compute.hasWorker(kind)) {
    runtime.compute.registerWorker(kind, factory);
  }
  return runtime.compute.submit<unknown, TOut>({
    kind,
    key,
    lane: 'job',
    input,
  }).promise;
}

/** Runs heightfield stock simulation (optionally directly over exported `.nc` G-code). */
export async function runStockSimJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly toolId: string;
  readonly segments: readonly CamToolpathResult['segments'][number][];
  readonly progress01: number;
  readonly gcodeText?: string | undefined;
}): Promise<StockSimulationResult | null> {
  const { mod, runtime, meshes } = args;
  const data = mod.resolveCamProject(runtime.store.getDocument());
  const setup = args.setupDraft ?? data.setup;
  const tool =
    data.tools.find((t) => t.id === args.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool || (args.segments.length === 0 && !args.gcodeText)) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const jobInput: StockSimulationInput = {
    stock,
    meshes: idxMeshes,
    tool,
    segments: args.segments,
    progress01: args.progress01,
    gridSize: 48,
    fixturePreset: data.setups?.[0]?.fixturePreset,
    gcodeText: args.gcodeText,
  };
  const keySuffix = String(Math.round(args.progress01 * 100));
  if (canAttemptCamSimGpuWorker()) {
    try {
      return await runCustomCamWorkerJob<StockSimulationResult>(
        runtime,
        mod.CAM_SIMULATE_GPU_JOB_KIND,
        mod.createCamSimGpuWorker,
        `sim-gpu:${keySuffix}`,
        jobInput,
      );
    } catch (err) {
      if (isComputeJobCancelledError(err)) throw err;
    }
  }
  const cpuRes = await runCamWorkerJob<StockSimulationResult>(
    mod,
    runtime,
    mod.CAM_SIMULATE_JOB_KIND,
    `sim:${keySuffix}`,
    jobInput,
  );
  return isFeatureEnabled('camSimWorker')
    ? { ...cpuRes, simBackend: 'main-thread-fallback' }
    : cpuRes;
}
