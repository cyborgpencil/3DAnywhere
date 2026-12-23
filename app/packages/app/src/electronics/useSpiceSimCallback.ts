import { useCallback, useState } from 'react';
import type { ElectronicsProjectData, ElectronicsSimulationConfig } from '@3da/core';
import type { SpiceSimulationResult } from '../../../features/electronics-mode/src/model/spiceSolverEngine';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

/** Lazy-loading callback hook invoking offline SPICE simulation in `spiceSim.worker.ts`. */
export function useSpiceSimCallback(args: {
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { showToast } = args;
  const [spiceResult, setSpiceResult] = useState<SpiceSimulationResult | null>(null);
  const [spiceRunning, setSpiceRunning] = useState(false);
  const [spiceStatus, setSpiceStatus] = useState<string | null>(null);

  const onRunSpiceSim = useCallback(
    (data: ElectronicsProjectData, config: ElectronicsSimulationConfig) => {
      setSpiceRunning(true);
      setSpiceStatus(`Running ${config.analysis.toUpperCase()}...`);
      void loadElectronicsModeFeature()
        .then(async (mod) => {
          const res = await mod.runSpiceSimInWorker(data, config, (pct, msg) => {
            setSpiceStatus(`${msg} (${String(pct)}%)`);
          });
          if (!res) {
            setSpiceStatus('Cancelled');
            return;
          }
          setSpiceResult(res);
          const summary =
            res.cutoffHz !== undefined
              ? `${res.analysis.toUpperCase()} ok · fc ${res.cutoffHz.toFixed(0)} Hz (${String(res.elapsedMs)} ms)`
              : `${res.analysis.toUpperCase()} ok · ${String(res.traces.length)} trace(s) (${String(res.elapsedMs)} ms)`;
          setSpiceStatus(summary);
          showToast(summary, 'success');
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          setSpiceStatus(`Error: ${msg}`);
          showToast(`SPICE failed: ${msg}`, 'warn');
        })
        .finally(() => {
          setSpiceRunning(false);
        });
    },
    [showToast],
  );

  const onCancelSpiceSim = useCallback(() => {
    void loadElectronicsModeFeature().then((mod) => {
      mod.cancelActiveSpiceSim();
      setSpiceRunning(false);
      setSpiceStatus('Cancelled');
    });
  }, []);

  return { spiceResult, spiceRunning, spiceStatus, onRunSpiceSim, onCancelSpiceSim };
}
