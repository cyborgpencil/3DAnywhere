import {
  addCamOperationCommand,
  setCamSetupCommand,
  updateCamOperationCommand,
  type CamProbeMacroKind,
  type CamStockSetup,
} from '@3da/core';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam4AxisDraft,
  CamRotaryToolpathInput,
  CamRotaryToolpathResult,
  CamToolpathResult,
  CylinderSimOpPass,
  CylinderSimulationInput,
  CylinderSimulationResult,
} from './camFeature';
import { buildMultiOpGcodeForDoc, runCamWorkerJob, toWorkerMeshes } from './camJobRunners';
import type { CamFeatureModule } from './camLoader';

export function default4AxisDraft(
  mod: CamFeatureModule,
  setup?: CamStockSetup | null,
): Cam4AxisDraft {
  return {
    mode: '3plus1',
    passKind: 'rough',
    stockToLeaveMm: 0.5,
    squareStock: setup?.squareRotaryBlank ?? false,
    toolId: mod.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-ball-3',
    diameterMm: setup?.cylinderDiameterMm ?? 60,
    lengthMm: setup?.cylinderLengthMm ?? 140,
    chuckKeepOutMm: setup?.chuckKeepOutMm ?? mod.CARVERA_AIR_4AXIS_MM.defaultChuckKeepOutMm,
    tailstockEnabled: setup?.tailstockEnabled ?? true,
    tailstockKeepOutMm:
      setup?.tailstockKeepOutMm ?? mod.CARVERA_AIR_4AXIS_MM.defaultTailstockKeepOutMm,
    stepoverMm: 4,
    stepdownMm: 2,
    shrinkA: true,
  };
}

function buildRotaryOpPayload(args: {
  readonly opId: string;
  readonly passKind: 'rough' | 'finish';
  readonly stockToLeaveMm: number;
  readonly toolId: string;
  readonly meshes: readonly BodyMeshView[];
  readonly draft: Cam4AxisDraft;
  readonly geometryHash: string;
}) {
  const { draft, passKind } = args;
  const passLabel = passKind === 'finish' ? 'Finish' : 'Rough';
  return {
    id: args.opId,
    name:
      draft.mode === 'wrap-g93'
        ? `4-Axis Wrap G93 ${passLabel}`
        : `4-Axis 3+1 Indexed ${passLabel}`,
    suppressed: false,
    kind: draft.mode === 'wrap-g93' ? ('rotary-wrap' as const) : ('rotary-indexed' as const),
    toolId: args.toolId,
    targetBodyIds: args.meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: args.stockToLeaveMm,
    climb: true,
    rampLeadIn: false,
    rotaryMode: draft.mode,
    rotaryPassKind: passKind,
    rotaryStartDeg: 0,
    rotaryEndDeg: 360,
    rotaryShrinkA: draft.shrinkA,
    geometryHash: args.geometryHash,
  };
}

function buildRotarySetup(baseSetup: CamStockSetup, draft: Cam4AxisDraft): CamStockSetup {
  return {
    ...baseSetup,
    wcsOrigin: 'part-origin',
    stockShape: 'cylinder',
    cylinderDiameterMm: draft.diameterMm,
    cylinderLengthMm: draft.lengthMm,
    chuckKeepOutMm: draft.chuckKeepOutMm,
    tailstockEnabled: draft.tailstockEnabled,
    tailstockKeepOutMm: draft.tailstockKeepOutMm,
    squareRotaryBlank: Boolean(draft.squareStock),
  };
}

/** Runs 4-Axis Indexed 3+1 or Continuous Wrap G93 inside `camEngine.worker.ts`. */
export async function run4AxisJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly draft: Cam4AxisDraft;
  readonly opResults?: Readonly<Record<string, CamToolpathResult>> | undefined;
}) {
  const { mod, runtime, meshes, draft } = args;
  const doc = runtime.store.getDocument();
  const data = mod.resolveCamProject(doc);
  const passKind = draft.passKind ?? 'rough';
  const stockToLeaveMm = draft.stockToLeaveMm ?? (passKind === 'rough' ? 0.5 : 0);
  const nextSetup = buildRotarySetup(args.setupDraft ?? data.setup, draft);
  runtime.store.dispatch(setCamSetupCommand(nextSetup));
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;

  const idxMeshes = toWorkerMeshes(meshes);
  const cylinder = mod.resolveCylinderStockSpec(nextSetup);
  const computed = await runCamWorkerJob<CamRotaryToolpathResult>(
    mod,
    runtime,
    mod.CAM_4AXIS_JOB_KIND,
    `4axis:${draft.mode}:${passKind}`,
    {
      mode: draft.mode,
      passKind,
      meshes: idxMeshes,
      cylinder,
      tool,
      stepoverMm: draft.stepoverMm,
      stepdownMm: draft.stepdownMm,
      stockToLeaveMm,
      safeZMm: nextSetup.safeZMm,
      rotaryStartDeg: 0,
      rotaryEndDeg: 360,
    } satisfies CamRotaryToolpathInput,
  );
  const opId = `op-rotary-${draft.mode}-${passKind}`;
  const opPayload = buildRotaryOpPayload({
    opId,
    passKind,
    stockToLeaveMm,
    toolId: tool.id,
    meshes,
    draft,
    geometryHash: mod.computeCamGeometryHash(doc, nextSetup),
  });
  const existing = data.operations.some((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existing
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), nextSetup);
  const gcode = args.opResults
    ? buildMultiOpGcodeForDoc({
        mod,
        runtime,
        meshes,
        setupDraft: nextSetup,
        opResults: args.opResults,
        latestResult: { opId, computed },
      })
    : mod.generateCamGcode({
        setup: nextSetup,
        tool,
        operation: opPayload,
        stock,
        segments: computed.segments,
      });
  return { opId, computed, gcode, tool, nextSetup };
}

/** Runs cylindrical radial heightmap simulation in `camEngine.worker.ts`. */
export async function runCylinderSimJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly setupDraft: CamStockSetup | null;
  readonly draft: Cam4AxisDraft;
  readonly result: CamRotaryToolpathResult;
  readonly opResults?: Readonly<Record<string, CamToolpathResult>> | undefined;
  readonly progress01?: number | undefined;
}): Promise<CylinderSimulationResult | null> {
  const { mod, runtime, draft, result } = args;
  const data = mod.resolveCamProject(runtime.store.getDocument());
  const setup: CamStockSetup = {
    ...(args.setupDraft ?? data.setup),
    stockShape: 'cylinder',
    cylinderDiameterMm: draft.diameterMm,
    cylinderLengthMm: draft.lengthMm,
    chuckKeepOutMm: draft.chuckKeepOutMm,
    tailstockEnabled: draft.tailstockEnabled,
    tailstockKeepOutMm: draft.tailstockKeepOutMm,
    squareRotaryBlank: Boolean(draft.squareStock),
  };
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const opPasses: CylinderSimOpPass[] = [];
  if (args.opResults) {
    for (const op of data.operations) {
      if (op.suppressed || (op.kind !== 'rotary-wrap' && op.kind !== 'rotary-indexed')) continue;
      const opRes = args.opResults[op.id];
      const opTool = data.tools.find((t) => t.id === op.toolId) ?? tool;
      if (opRes && opRes.segments.length > 0) {
        opPasses.push({ tool: opTool, segments: opRes.segments });
      }
    }
  }
  const input: CylinderSimulationInput = {
    cylinder: mod.resolveCylinderStockSpec(setup),
    tool,
    segments: result.segments,
    ...(opPasses.length > 0 ? { opPasses } : {}),
    progress01: Math.min(1, Math.max(0, args.progress01 ?? 1)),
  };
  return runCamWorkerJob<CylinderSimulationResult>(
    mod,
    runtime,
    mod.CAM_CYLINDER_SIM_JOB_KIND,
    '4axis:cyl-sim',
    input,
  );
}

/** Appends/updates a probe macro operation and refreshes combined `.nc` G-code. */
export function recordProbeMacroInDoc(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly macroKind: CamProbeMacroKind;
  readonly probeNc: string;
}): string {
  const { mod, runtime, meshes, macroKind, probeNc } = args;
  const doc = runtime.store.getDocument();
  const data = mod.resolveCamProject(doc);
  const opPayload = {
    id: `op-probe-${macroKind}`,
    name: `Probe ${macroKind}`,
    suppressed: false,
    kind: 'probe-macro' as const,
    toolId: data.tools[0]?.id ?? mod.DEFAULT_CAM_TOOLS[0]?.id ?? 'tool-flat-6',
    targetBodyIds: [],
    stepoverMm: 1,
    stepdownMm: 1,
    stockToLeaveMm: 0,
    climb: true,
    rampLeadIn: false,
    probeMacroKind: macroKind,
    customGcode: probeNc,
  };
  const existing = data.operations.some((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existing
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  return (
    buildMultiOpGcodeForDoc({
      mod,
      runtime,
      meshes,
      setupDraft: args.setupDraft,
      opResults: {},
    }) || probeNc
  );
}
