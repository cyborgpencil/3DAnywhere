import { useCallback, useState } from 'react';
import type { ElectronicsProjectData } from '@3da/core';
import type { AutorouterOptions } from '../../../features/electronics-mode/src/model/autorouterEngine';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

/** Lazy-loading autorouter worker callbacks keeping `initial-load` JS flat. */
export function usePcbAutorouterCallback(args: {
  readonly commitElectronics: (next: ElectronicsProjectData, label: string) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { commitElectronics, showToast } = args;
  const [autorouterStatus, setAutorouterStatus] = useState<string | null>(null);
  const [autorouterRunning, setAutorouterRunning] = useState(false);

  const onRunAutorouter = useCallback(
    (data: ElectronicsProjectData, options: AutorouterOptions) => {
      setAutorouterRunning(true);
      setAutorouterStatus('Starting worker...');
      void loadElectronicsModeFeature()
        .then((mod) =>
          mod.runPcbAutorouterInWorker(data, options, (pct, msg) => {
            setAutorouterStatus(`${String(pct)}% · ${msg}`);
          }),
        )
        .then((res) => {
          if (!res) {
            setAutorouterStatus('Cancelled');
            showToast('Autorouter cancelled', 'warn');
            return;
          }
          commitElectronics(
            {
              ...data,
              pcb2d: { ...data.pcb2d, traces: res.traces, vias: res.vias },
            },
            `Autoroute (${res.effort}, ${String(res.routedNetCount)} net(s))`,
          );
          const summary = `Routed ${String(res.routedNetCount)} (${String(res.unroutedCount)} open, ${String(res.viaCount)} vias, ${String(res.elapsedMs)} ms)`;
          setAutorouterStatus(summary);
          showToast(summary, res.unroutedCount === 0 ? 'success' : 'warn');
        })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Autorouter failed';
          setAutorouterStatus(msg);
          showToast(msg, 'warn');
        })
        .finally(() => {
          setAutorouterRunning(false);
        });
    },
    [commitElectronics, showToast],
  );

  const onCancelAutorouter = useCallback(() => {
    void loadElectronicsModeFeature().then((mod) => {
      mod.cancelActivePcbAutorouter();
    });
  }, []);

  return { autorouterStatus, autorouterRunning, onRunAutorouter, onCancelAutorouter };
}
