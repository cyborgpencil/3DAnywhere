import {
  addCamOperationCommand,
  setCamSetupCommand,
  updateCamOperationCommand,
  type CamProbeMacroKind,
  type CamStockSetup,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import { useCallback } from 'react';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  Cam4AxisDraft,
  CamRotaryToolpathInput,
  CamRotaryToolpathResult,
  CylinderSimulationInput,
  CylinderSimulationResult,
} from './camFeature';
import { buildMultiOpGcodeForDoc, runCamWorkerJob, toWorkerMeshes } from './camJobRunners';
import type { CamFeatureModule } from './camLoader';
import type { CamOpsDeps } from './camSessionHelpers';

export function default4AxisDraft(
  mod: CamFeatureModule,
  setup?: CamStockSetup | null,
): Cam4AxisDraft {
  return {
    mode: '3plus1',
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

/** Runs 4-Axis Indexed 3+1 or Continuous Wrap G93 inside `camEngine.worker.ts`. */
export async function run4AxisJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly setupDraft: CamStockSetup | null;
  readonly draft: Cam4AxisDraft;
}) {
  const { mod, runtime, meshes, draft } = args;
  const doc = runtime.store.getDocument();
  const data = mod.resolveCamProject(doc);
  const nextSetup: CamStockSetup = {
    ...(args.setupDraft ?? data.setup),
    stockShape: 'cylinder',
    cylinderDiameterMm: draft.diameterMm,
    cylinderLengthMm: draft.lengthMm,
    chuckKeepOutMm: draft.chuckKeepOutMm,
    tailstockEnabled: draft.tailstockEnabled,
    tailstockKeepOutMm: draft.tailstockKeepOutMm,
  };
  runtime.store.dispatch(setCamSetupCommand(nextSetup));
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;

  const idxMeshes = toWorkerMeshes(meshes);
  const cylinder = mod.resolveCylinderStockSpec(nextSetup);
  const jobInput: CamRotaryToolpathInput = {
    mode: draft.mode,
    meshes: idxMeshes,
    cylinder,
    tool,
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: 0.1,
    safeZMm: nextSetup.safeZMm,
    rotaryStartDeg: 0,
    rotaryEndDeg: 360,
  };
  const computed = await runCamWorkerJob<CamRotaryToolpathResult>(
    mod,
    runtime,
    mod.CAM_4AXIS_JOB_KIND,
    `4axis:${draft.mode}`,
    jobInput,
  );
  const opKind = draft.mode === 'wrap-g93' ? 'rotary-wrap' : 'rotary-indexed';
  const opId = draft.mode === 'wrap-g93' ? 'op-rotary-wrap-1' : 'op-rotary-idx-1';
  const opPayload = {
    id: opId,
    name: draft.mode === 'wrap-g93' ? '4-Axis Wrap G93' : '4-Axis 3+1 Indexed',
    suppressed: false,
    kind: opKind,
    toolId: tool.id,
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: draft.stepoverMm,
    stepdownMm: draft.stepdownMm,
    stockToLeaveMm: 0.1,
    climb: true,
    rampLeadIn: false,
    rotaryMode: draft.mode,
    rotaryStartDeg: 0,
    rotaryEndDeg: 360,
    rotaryShrinkA: draft.shrinkA,
    geometryHash: mod.computeCamGeometryHash(doc, nextSetup),
  } as const;

  const existing = data.operations.some((o) => o.id === opPayload.id);
  runtime.store.dispatch(
    existing
      ? updateCamOperationCommand(opPayload.id, opPayload)
      : addCamOperationCommand(opPayload),
  );
  const stock = mod.computeStockBox(mod.computeBodiesBoundsMm(idxMeshes), nextSetup);
  const gcode = mod.generateCamGcode({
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
  };
  const tool =
    data.tools.find((t) => t.id === draft.toolId) ?? data.tools[0] ?? mod.DEFAULT_CAM_TOOLS[0];
  if (!tool) return null;
  const input: CylinderSimulationInput = {
    cylinder: mod.resolveCylinderStockSpec(setup),
    tool,
    segments: result.segments,
    progress01: 1,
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

/** React handlers for CAM v3 (4-Axis Rotary, Cylindrical Sim & Probe Macros). */
export function useCamV3Handlers(deps: CamOpsDeps, ensureLoaded: () => Promise<CamFeatureModule>) {
  const { runtime, setupDraft, showToast } = deps;
  const onGenerate4Axis = useCallback(async () => {
    const mod = await ensureLoaded();
    deps.setBusy(true);
    deps.setProgressText('Computing 4-Axis rotary path…');
    try {
      const out = await run4AxisJob({
        mod,
        runtime,
        meshes: deps.meshes,
        setupDraft,
        draft: deps.draft4Axis ?? default4AxisDraft(mod, setupDraft),
      });
      if (!out) return;
      deps.setSetupDraft(out.nextSetup);
      deps.setRotaryResult(out.computed);
      deps.setResult(out.computed);
      deps.setOpResults((cur) => ({ ...cur, [out.opId]: out.computed }));
      deps.setCylSimResult(null);
      deps.setNcText(out.gcode);
      showToast(`Generated ${String(out.computed.segments.length)} 4-axis rotary segments`);
    } catch (err) {
      if (!isComputeJobCancelledError(err)) {
        showToast(err instanceof Error ? err.message : '4-Axis CAM failed', 'warn');
      }
    } finally {
      deps.setBusy(false);
      deps.setProgressText(null);
    }
  }, [deps, ensureLoaded, runtime, setupDraft, showToast]);

  const onRunCylinderSim = useCallback(async () => {
    if (!deps.rotaryResult) return;
    const mod = await ensureLoaded();
    deps.setBusy(true);
    try {
      const sim = await runCylinderSimJob({
        mod,
        runtime,
        setupDraft,
        draft: deps.draft4Axis ?? default4AxisDraft(mod, setupDraft),
        result: deps.rotaryResult,
      });
      if (sim) deps.setCylSimResult(sim);
    } finally {
      deps.setBusy(false);
    }
  }, [deps, ensureLoaded, runtime, setupDraft]);

  const onEmitProbeNc = useCallback(
    (probeNc: string, macroKind: CamProbeMacroKind) => {
      void ensureLoaded().then((mod) => {
        const nextNc = recordProbeMacroInDoc({
          mod,
          runtime,
          meshes: deps.meshes,
          setupDraft,
          macroKind,
          probeNc,
        });
        deps.setNcText(nextNc);
        showToast(`Added probe macro (${macroKind}) to .nc program`);
      });
    },
    [deps, ensureLoaded, runtime, setupDraft, showToast],
  );

  return { onGenerate4Axis, onRunCylinderSim, onEmitProbeNc };
}
