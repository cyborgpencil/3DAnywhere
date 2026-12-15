import { isComputeJobCancelledError } from '@3da/compute';
import { useCallback, useState } from 'react';
import type { BodyMeshView } from '../model/rebuildController';
import type { AppRuntime } from '../runtime';
import type { CamLaserDraft, LaserSimulationResult, LaserToolpathOutput } from './camFeature';
import type { CamFeatureModule } from './camLoader';

function runLaserDownload(
  deps: {
    readonly feature: CamFeatureModule | null;
    readonly ensureLoaded: () => Promise<CamFeatureModule>;
  },
  run: (mod: CamFeatureModule) => void,
): void {
  if (deps.feature) run(deps.feature);
  else void deps.ensureLoaded().then(run);
}

/** State + handlers hook for CAM Laser Mode inside `useCamSession`. */
export function useCamLaserHandlers(deps: {
  readonly runtime: AppRuntime;
  readonly feature: CamFeatureModule | null;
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

  const onGenerateLaser = useCallback(async () => {
    if (!laserDraft) return;
    const mod = await deps.ensureLoaded();
    await mod.executeLaserGenerate(deps, laserDraft, setLaserResult, setLaserSimResult);
  }, [deps, laserDraft]);

  const onSimulateLaser = useCallback(
    async (progress01?: number) => {
      if (!laserDraft || !laserResult) return;
      const mod = await deps.ensureLoaded();
      deps.setBusy(true);
      try {
        setLaserSimResult(
          await mod.runLaserSimJob({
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
    const gcodeText = laserResult.gcodeText;
    runLaserDownload(deps, (mod) => {
      mod.downloadNcText('tmp.gcode', gcodeText);
      const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastExportLabel(`tmp.gcode @ ${stamp}`);
      deps.showToast(
        'Downloaded tmp.gcode for TF card (overwrite card root copy cleanly).',
        'success',
      );
    });
  }, [deps, laserResult]);

  const onDownloadFrameGcode = useCallback(() => {
    if (!laserResult) return;
    const frameGcodeText = laserResult.frameGcodeText;
    runLaserDownload(deps, (mod) => {
      mod.downloadNcText('frame.gcode', frameGcodeText);
      deps.showToast('Downloaded frame.gcode (2% framing perimeter).', 'success');
    });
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
