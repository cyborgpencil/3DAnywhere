import {
  addCamOperationCommand,
  updateCamOperationCommand,
  type CamStockSetup,
  type ProjectDocument,
} from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import { useCallback, useState } from 'react';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type {
  CamLaserDraft,
  LaserGenerateJobInput,
  LaserSimulationResult,
  LaserToolpathOutput,
} from './camFeature';
import { runCamWorkerJob, toWorkerMeshes } from './camJobRunners';
import type { CamFeatureModule } from './camLoader';
import { downloadNcText } from './camVisualHelpers';

export function defaultLaserDraft(setup?: CamStockSetup | null): CamLaserDraft {
  const machine =
    setup?.machine === 'xtool-d1-pro' ||
    setup?.machine === 'xtool-d1-pro-ext' ||
    setup?.machine === 'diode-laser-grbl'
      ? setup.machine
      : 'xtool-d1-pro';
  const side = 16;
  const grayscale = Array.from({ length: side * side }, (_, idx) => {
    const x = idx % side;
    const y = Math.floor(idx / side);
    return Math.round(((x + y) / (side * 2)) * 220);
  });
  return {
    tab: 'generate',
    machine,
    jobKind: 'vector',
    vectorMode: 'line',
    imageMode: 'grayscale',
    powerMode: 'm4',
    powerPct: 85,
    speedMmMin: 1200,
    passes: 2,
    zStepMm: 1.5,
    kerfMm: 0.15,
    lineIntervalMm: 0.4,
    dpi: 254,
    imageWidthMm: 40,
    imageHeightMm: 40,
    widthPx: side,
    heightPx: side,
    grayscale,
  };
}

function buildLaserWorkerInput(
  mod: CamFeatureModule,
  doc: ProjectDocument,
  meshes: readonly BodyMeshView[],
  draft: CamLaserDraft,
  opId: string,
): LaserGenerateJobInput {
  if (draft.jobKind === 'image') {
    return {
      kind: 'image',
      image: {
        machine: draft.machine,
        widthPx: draft.widthPx,
        heightPx: draft.heightPx,
        grayscale: draft.grayscale,
        widthMm: draft.imageWidthMm,
        heightMm: draft.imageHeightMm,
        originMm: { x: 10, y: 10 },
        imageMode: draft.imageMode,
        dpi: draft.dpi,
        powerPct: draft.powerPct,
        speedMmMin: draft.speedMmMin,
        powerMode: draft.powerMode,
        toolId: 'tool-laser-20w',
        operationId: opId,
      },
    };
  }
  const sketchLoops = mod.extractSketchLoops2d(doc);
  const bodyLoops = mod.extractMeshSilhouetteLoops2d(toWorkerMeshes(meshes));
  const regions = sketchLoops.regions.length > 0 ? sketchLoops.regions : bodyLoops.regions;
  return {
    kind: 'vector',
    vector: {
      machine: draft.machine,
      regions,
      openChains: sketchLoops.openChains,
      laserMode: draft.vectorMode,
      powerPct: draft.powerPct,
      speedMmMin: draft.speedMmMin,
      passes: draft.passes,
      zStepMm: draft.zStepMm,
      kerfMm: draft.kerfMm,
      lineIntervalMm: draft.lineIntervalMm,
      powerMode: draft.powerMode,
      toolId: 'tool-laser-20w',
      operationId: opId,
    },
  };
}

export async function runLaserGenJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly draft: CamLaserDraft;
}): Promise<LaserToolpathOutput> {
  const { mod, runtime, meshes, draft } = args;
  const doc = runtime.store.getDocument();
  const data = mod.resolveCamProject(doc);
  const opId = draft.jobKind === 'image' ? 'op-laser-image-1' : 'op-laser-vector-1';
  const input = buildLaserWorkerInput(mod, doc, meshes, draft, opId);
  const out = await runCamWorkerJob<LaserToolpathOutput>(
    mod,
    runtime,
    mod.CAM_LASER_GEN_JOB_KIND,
    `laser:${draft.jobKind}:${draft.machine}`,
    input,
  );
  const payload = {
    id: opId,
    name: draft.jobKind === 'image' ? `Laser ${draft.imageMode}` : `Laser ${draft.vectorMode}`,
    suppressed: false,
    kind: draft.jobKind === 'image' ? ('laser-image' as const) : ('laser-vector' as const),
    toolId: data.tools[0]?.id ?? 'tool-ball-3',
    targetBodyIds: meshes.map((m) => m.featureId ?? m.handleId),
    stepoverMm: draft.lineIntervalMm,
    stepdownMm: draft.zStepMm,
    stockToLeaveMm: 0,
    climb: true,
    rampLeadIn: false,
    laserMode: draft.jobKind === 'image' ? draft.imageMode : draft.vectorMode,
    laserPowerPct: draft.powerPct,
    laserSpeedMmMin: draft.speedMmMin,
    laserPasses: draft.passes,
    laserZStepMm: draft.zStepMm,
    laserKerfMm: draft.kerfMm,
    laserLineIntervalMm: draft.lineIntervalMm,
    laserDpi: draft.dpi,
    laserPowerMode: draft.powerMode,
  };
  const exists = data.operations.some((op) => op.id === opId);
  runtime.store.dispatch(
    exists ? updateCamOperationCommand(opId, payload) : addCamOperationCommand(payload),
  );
  return out;
}

export async function runLaserSimJob(args: {
  readonly mod: CamFeatureModule;
  readonly runtime: AppRuntime;
  readonly draft: CamLaserDraft;
  readonly gcodeText: string;
  readonly progress01?: number | undefined;
}): Promise<LaserSimulationResult> {
  return runCamWorkerJob<LaserSimulationResult>(
    args.mod,
    args.runtime,
    args.mod.CAM_LASER_SIM_JOB_KIND,
    `laser-sim:${String(args.progress01 ?? 1)}`,
    { machine: args.draft.machine, gcodeText: args.gcodeText, progress01: args.progress01 ?? 1 },
  );
}

async function executeLaserGenerate(
  deps: {
    readonly runtime: AppRuntime;
    readonly meshes: readonly BodyMeshView[];
    readonly ensureLoaded: () => Promise<CamFeatureModule>;
    readonly setBusy: (v: boolean) => void;
    readonly setResult: (r: LaserToolpathOutput | null) => void;
    readonly setNcText: (s: string | null) => void;
    readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
  },
  laserDraft: CamLaserDraft,
  setLaserResult: (r: LaserToolpathOutput | null) => void,
  setLaserSimResult: (r: LaserSimulationResult | null) => void,
): Promise<void> {
  const mod = await deps.ensureLoaded();
  deps.setBusy(true);
  try {
    const out = await runLaserGenJob({
      mod,
      runtime: deps.runtime,
      meshes: deps.meshes,
      draft: laserDraft,
    });
    setLaserResult(out);
    deps.setResult(out);
    deps.setNcText(out.gcodeText);
    const sim = await runLaserSimJob({
      mod,
      runtime: deps.runtime,
      draft: laserDraft,
      gcodeText: out.gcodeText,
      progress01: 1,
    });
    setLaserSimResult(sim);
    deps.showToast(
      `Laser: ${String(out.segments.length)} moves (~${out.estMinutes.toFixed(2)} min)`,
      'success',
    );
  } catch (err) {
    if (!isComputeJobCancelledError(err)) {
      deps.showToast(err instanceof Error ? err.message : 'Laser failed', 'warn');
    }
  } finally {
    deps.setBusy(false);
  }
}

/** State + handlers hook for CAM Laser Mode inside `useCamSession`. */
export function useCamLaserHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly meshes: readonly BodyMeshView[];
  readonly ensureLoaded: () => Promise<CamFeatureModule>;
  readonly setBusy: (v: boolean) => void;
  readonly setResult: (r: LaserToolpathOutput | null) => void;
  readonly setNcText: (s: string | null) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const [laserDraft, setLaserDraft] = useState<CamLaserDraft | null>(null);
  const [laserResult, setLaserResult] = useState<LaserToolpathOutput | null>(null);
  const [laserSimResult, setLaserSimResult] = useState<LaserSimulationResult | null>(null);
  const [lastExportLabel, setLastExportLabel] = useState<string | null>(null);

  const onGenerateLaser = useCallback(() => {
    if (laserDraft) {
      return executeLaserGenerate(deps, laserDraft, setLaserResult, setLaserSimResult);
    }
    return Promise.resolve();
  }, [deps, laserDraft]);

  const onSimulateLaser = useCallback(
    async (progress01?: number) => {
      if (!laserDraft || !laserResult) return;
      const mod = await deps.ensureLoaded();
      deps.setBusy(true);
      try {
        setLaserSimResult(
          await runLaserSimJob({
            mod,
            runtime: deps.runtime,
            draft: laserDraft,
            gcodeText: laserResult.gcodeText,
            progress01,
          }),
        );
      } catch (err) {
        if (!isComputeJobCancelledError(err)) {
          deps.showToast(err instanceof Error ? err.message : 'Laser sim failed', 'warn');
        }
      } finally {
        deps.setBusy(false);
      }
    },
    [deps, laserDraft, laserResult],
  );

  const onDownloadTmpGcode = useCallback(() => {
    if (!laserResult) return;
    downloadNcText('tmp.gcode', laserResult.gcodeText);
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setLastExportLabel(`tmp.gcode @ ${stamp}`);
    deps.showToast(
      'Downloaded tmp.gcode for TF card (overwrite card root copy cleanly).',
      'success',
    );
  }, [deps, laserResult]);

  const onDownloadFrameGcode = useCallback(() => {
    if (!laserResult) return;
    downloadNcText('frame.gcode', laserResult.frameGcodeText);
    deps.showToast('Downloaded frame.gcode (2% framing perimeter).', 'success');
  }, [deps, laserResult]);

  return {
    laserDraft,
    setLaserDraft,
    laserResult,
    laserSimResult,
    lastExportLabel,
    onGenerateLaser,
    onSimulateLaser,
    onDownloadTmpGcode,
    onDownloadFrameGcode,
  };
}

export function pickLaserChromeHandlers(s: ReturnType<typeof useCamLaserHandlers>) {
  return {
    onChangeLaser: (p: Partial<CamLaserDraft>) => {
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
  };
}
