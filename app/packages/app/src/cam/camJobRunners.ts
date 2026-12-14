import {
  addCamOperationCommand,
  updateCamOperationCommand,
  type CamStockSetup,
  type ProjectDocument,
} from '@3da/core';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam25dDraft,
  Cam25dInput,
  CamDrillHole,
  CamToolpathResult,
  DrillingDraft,
  DrillingToolpathInput,
  DrillingToolpathResult,
  FinishingDraft,
  FinishingToolpathInput,
  MultiOpGcodeEntry,
  RoughingDraft,
  RoughingToolpathInput,
} from './camFeature';
import type { CamFeatureModule } from './camLoader';
import { buildFlowlineJobFields } from './useCamFlowlineState';

export function toIndexedMeshes(meshes: readonly BodyMeshView[]) {
  return meshes.map((m) => ({ positions: m.mesh.positionsMm, indices: m.mesh.indices }));
}

export function toWorkerMeshes(meshes: readonly BodyMeshView[]) {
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
  const kind =
    op.kind === 'waterline-finishing' ||
    op.kind === 'scallop-finishing' ||
    op.kind === 'pencil-finishing' ||
    op.kind === 'steep-shallow-finishing' ||
    op.kind === 'flowline-finishing'
      ? op.kind
      : 'parallel-finishing';
  return {
    kind,
    toolId: op.toolId,
    stepoverMm: op.stepoverMm,
    stepdownMm: op.stepdownMm,
    stockToLeaveMm: op.stockToLeaveMm,
    angleDeg: op.angleDeg ?? 0,
    steepShallowDeg: op.steepShallowDeg ?? 45,
    scallopCuspMm: op.scallopCuspMm ?? 0.015,
    flowlineFaceIds: op.flowlineFaceIds ?? [],
    flowlineGuideAId: op.flowlineGuideAId,
    flowlineGuideBId: op.flowlineGuideBId,
    flowlineDirection: op.flowlineDirection ?? 'along',
    climb: op.climb,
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

export function default25dDraft(mod: CamFeatureModule): Cam25dDraft {
  return {
    kind: 'contour-2d',
    toolId: mod.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
    cutDepthMm: 3,
    startZMm: 0,
    stepdownMm: 1.5,
    stepoverMm: 2,
    side: 'outside',
    climb: true,
    pocketStrategy: 'offset-in',
    leadInArcMm: 1,
    rampAngleDeg: 5,
    tabsEnabled: false,
    tabCount: 4,
    tabWidthMm: 4,
    tabHeightMm: 1.5,
    threadKind: 'internal',
    threadMajorDiaMm: 10,
    threadPitchMm: 1.5,
    threadDepthMm: 9,
    threadEndZMm: -9,
    threadPasses: 2,
    threadCenterXMm: 0,
    threadCenterYMm: 0,
    customGcode: '(Custom G-code)',
  };
}

export function buildMultiOpGcodeForDoc(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly opResults: Readonly<Record<string, CamToolpathResult>>;
  readonly latestResult?: { readonly opId: string; readonly computed: CamToolpathResult };
}): string {
  const doc = args.runtime.store.getDocument();
  const data = args.mod.resolveCamProject(doc);
  const setup = args.setupDraft ?? data.setup;
  const idxMeshes = toIndexedMeshes(args.meshes);
  const stock = args.mod.computeStockBox(args.mod.computeBodiesBoundsMm(idxMeshes), setup);
  const entries: MultiOpGcodeEntry[] = [];
  for (const op of data.operations) {
    if (op.suppressed) continue;
    const tool =
      data.tools.find((t) => t.id === op.toolId) ?? data.tools[0] ?? args.mod.DEFAULT_CAM_TOOLS[0];
    if (!tool) continue;
    const res =
      args.latestResult?.opId === op.id ? args.latestResult.computed : args.opResults[op.id];
    if (!res && op.kind !== 'custom-gcode') continue;
    entries.push({
      operation: op,
      tool,
      segments: res?.segments ?? [],
      ir: res?.ir,
    });
  }
  if (entries.length === 0) return '';
  return args.mod.generateMultiOpCamGcode({
    projectName: doc.name,
    setup,
    stock,
    operations: entries,
  });
}

export async function runCamWorkerJob<TOut>(
  mod: CamFeatureModule,
  runtime: AppRuntime,
  kind: string,
  key: string,
  input: unknown,
  onProgress?: (text: string) => void,
): Promise<TOut> {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Worker is required for CAM toolpaths.');
  }
  if (!runtime.compute.hasWorker(kind)) {
    runtime.compute.registerWorker(kind, mod.createCamComputeWorker);
  }
  const handle = runtime.compute.submit<unknown, TOut>({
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
  const flow = buildFlowlineJobFields(mod, meshes, draft);
  const jobInput: FinishingToolpathInput = {
    kind: draft.kind,
    meshes: idxMeshes,
    stock,
    tool,
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    angleDeg: draft.angleDeg,
    safeZMm: setup.safeZMm,
    steepShallowDeg: draft.steepShallowDeg,
    scallopCuspMm: draft.scallopCuspMm,
    ...flow.workerInput,
  };
  const computed = await runCamWorkerJob<CamToolpathResult>(
    mod,
    runtime,
    mod.CAM_FINISHING_JOB_KIND,
    `finishing:${draft.kind}`,
    jobInput,
    args.onProgress,
  );
  const opPayload = {
    id: doc.cam?.operations[0]?.id ?? 'op-finishing-1',
    name:
      draft.kind === 'flowline-finishing' ? '3D Flowline Finishing' : `3D ${draft.kind} Finishing`,
    suppressed: false,
    kind: draft.kind,
    toolId: tool.id,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    climb: draft.climb ?? true,
    rampLeadIn: false,
    angleDeg: draft.angleDeg,
    steepShallowDeg: draft.steepShallowDeg,
    scallopCuspMm: draft.scallopCuspMm,
    ...flow.opFields,
    geometryHash: mod.computeCamGeometryHash(doc, setup),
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
  const jobInput: RoughingToolpathInput = {
    meshes: idxMeshes,
    stock,
    tool,
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: draft.stockToLeaveMm,
    climb: draft.climb,
    rampLeadIn: draft.rampLeadIn,
    safeZMm: setup.safeZMm,
  };
  const computed = await runCamWorkerJob<CamToolpathResult>(
    mod,
    runtime,
    jobKind,
    `roughing:${draft.kind}`,
    jobInput,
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
    geometryHash: mod.computeCamGeometryHash(runtime.store.getDocument(), setup),
  };
  const existingRough = data.operations.find((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existingRough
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
  const jobInput: DrillingToolpathInput = {
    stock,
    tool,
    holes,
    peckDepthMm: peck,
    safeZMm: setup.safeZMm,
  };
  const computed = await runCamWorkerJob<DrillingToolpathResult>(
    mod,
    runtime,
    mod.CAM_DRILLING_JOB_KIND,
    'drilling',
    jobInput,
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
    geometryHash: mod.computeCamGeometryHash(doc, setup),
  };
  const existingDrill = data.operations.find((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existingDrill
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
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

function shared25dFields(d: Cam25dDraft) {
  return {
    side: d.side,
    climb: d.climb,
    pocketStrategy: d.pocketStrategy,
    leadInArcMm: d.leadInArcMm,
    rampAngleDeg: d.rampAngleDeg,
    tabsEnabled: d.tabsEnabled,
    tabCount: d.tabCount,
    tabWidthMm: d.tabWidthMm,
    tabHeightMm: d.tabHeightMm,
    optimalLoadPct: d.optimalLoadPct,
    restPriorToolDiaMm: d.restPriorToolDiaMm,
    chamferWidthMm: d.chamferWidthMm,
    chamferBottomClearanceMm: d.chamferBottomClearanceMm,
    threadKind: d.threadKind,
    threadMajorDiaMm: d.threadMajorDiaMm,
    threadPitchMm: d.threadPitchMm,
    threadDepthMm: d.threadDepthMm,
    threadEndZMm: d.threadEndZMm,
    threadPasses: d.threadPasses,
    threadCenterXMm: d.threadCenterXMm,
    threadCenterYMm: d.threadCenterYMm,
    customGcode: d.customGcode,
  };
}

function build25dOpPayload(args: {
  readonly mod: CamFeatureModule;
  readonly doc: ProjectDocument;
  readonly setup: CamStockSetup;
  readonly meshes: readonly BodyMeshView[];
  readonly d: Cam25dDraft;
  readonly toolId: string;
}) {
  const { mod, doc, setup, meshes, d, toolId } = args;
  return {
    id: `op-25d-${d.kind}`,
    name: `2.5D ${d.kind}`,
    suppressed: false,
    kind: d.kind,
    toolId,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: d.stepoverMm,
    stepdownMm: d.stepdownMm,
    stockToLeaveMm: 0,
    rampLeadIn: d.rampAngleDeg > 0,
    cutDepthMm: d.cutDepthMm,
    ...shared25dFields(d),
    geometryHash: mod.computeCamGeometryHash(doc, setup),
  };
}

export async function run25dJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly draft25d: Cam25dDraft;
  readonly opResults: Readonly<Record<string, CamToolpathResult>>;
  readonly onProgress: (text: string) => void;
}) {
  const { mod, runtime, meshes, draft25d: d } = args;
  const doc = runtime.store.getDocument();
  const data = mod.resolveCamProject(doc);
  const setup = args.setupDraft ?? data.setup;
  const tool =
    data.tools.find((t) => t.id === d.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const idxMeshes = toWorkerMeshes(meshes);
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), setup);
  const skLoops = mod.extractSketchLoops2d(doc);
  const loops =
    skLoops.regions.length > 0 || skLoops.openChains.length > 0
      ? skLoops
      : mod.extractMeshSilhouetteLoops2d(idxMeshes);
  const jobInput: Cam25dInput = {
    kind: d.kind,
    loops,
    stock,
    tool,
    cutDepthMm: d.kind === 'thread-mill' ? (d.threadDepthMm ?? d.cutDepthMm) : d.cutDepthMm,
    startZMm: d.kind === 'thread-mill' ? d.startZMm : stock.max.z,
    stepdownMm: d.stepdownMm,
    stepoverMm: d.stepoverMm,
    ...shared25dFields(d),
  };
  const computed = await runCamWorkerJob<CamToolpathResult>(
    mod,
    runtime,
    mod.CAM_25D_JOB_KIND,
    `25d:${d.kind}`,
    jobInput,
    args.onProgress,
  );
  const opPayload = build25dOpPayload({ mod, doc, setup, meshes, d, toolId: tool.id });
  const existing = data.operations.find((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existing
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  const gcode = buildMultiOpGcodeForDoc({
    mod,
    runtime,
    meshes,
    setupDraft: setup,
    opResults: args.opResults,
    latestResult: { opId: opPayload.id, computed },
  });
  return { opId: opPayload.id, computed, gcode, tool };
}
