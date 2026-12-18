import type { CamProbeMacroKind } from '@3da/core';
import { isComputeJobCancelledError } from '@3da/compute';
import { useCallback } from 'react';
import type { CamFeatureModule } from './camLoader';
import type { CamOpsDeps } from './camSessionHelpers';

function apply4AxisResult(
  deps: CamOpsDeps,
  mod: CamFeatureModule,
  out: NonNullable<Awaited<ReturnType<CamFeatureModule['run4AxisJob']>>>,
): void {
  const nextOpResults = { ...deps.opResults, [out.opId]: out.computed };
  const projectData = mod.resolveCamProject(deps.runtime.store.getDocument());
  const combinedSegs = projectData.operations
    .filter((op) => !op.suppressed && (op.kind === 'rotary-wrap' || op.kind === 'rotary-indexed'))
    .flatMap((op) => nextOpResults[op.id]?.segments ?? []);
  deps.setSetupDraft(out.nextSetup);
  deps.setRotaryResult(out.computed);
  deps.setResult(
    combinedSegs.length > 0 ? { ...out.computed, segments: combinedSegs } : out.computed,
  );
  deps.setOpResults(nextOpResults);
  deps.setCylSimResult(null);
  deps.setNcText(out.gcode);
  deps.showToast(`Generated ${String(out.computed.segments.length)} 4-axis rotary segments`);
}

/** React handlers for CAM v3 (4-Axis Rotary, Cylindrical Sim & Probe Macros). */
export function useCamV3Handlers(deps: CamOpsDeps, ensureLoaded: () => Promise<CamFeatureModule>) {
  const { runtime, setupDraft, showToast } = deps;
  const onGenerate4Axis = useCallback(async () => {
    const mod = await ensureLoaded();
    deps.setBusy(true);
    deps.setProgressText('Computing 4-Axis rotary path…');
    try {
      const out = await mod.run4AxisJob({
        mod,
        runtime,
        meshes: deps.meshes,
        setupDraft,
        draft: deps.draft4Axis ?? mod.default4AxisDraft(mod, setupDraft),
        opResults: deps.opResults,
      });
      if (out) apply4AxisResult(deps, mod, out);
    } catch (err) {
      if (!isComputeJobCancelledError(err)) {
        showToast(err instanceof Error ? err.message : '4-Axis CAM failed', 'warn');
      }
    } finally {
      deps.setBusy(false);
      deps.setProgressText(null);
    }
  }, [deps, ensureLoaded, runtime, setupDraft, showToast]);

  const onRunCylinderSim = useCallback(
    async (progress01 = 1) => {
      if (!deps.rotaryResult) return;
      const mod = await ensureLoaded();
      // Playback ticks (progress below 100 percent) stay quiet: no busy flicker.
      const oneShot = progress01 >= 1;
      if (oneShot) deps.setBusy(true);
      try {
        const sim = await mod.runCylinderSimJob({
          mod,
          runtime,
          setupDraft,
          draft: deps.draft4Axis ?? mod.default4AxisDraft(mod, setupDraft),
          result: deps.rotaryResult,
          opResults: deps.opResults,
          progress01,
        });
        if (sim) deps.setCylSimResult(sim);
      } finally {
        if (oneShot) deps.setBusy(false);
      }
    },
    [deps, ensureLoaded, runtime, setupDraft],
  );

  const onEmitProbeNc = useCallback(
    (probeNc: string, macroKind: CamProbeMacroKind) => {
      void ensureLoaded().then((mod) => {
        const nextNc = mod.recordProbeMacroInDoc({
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
