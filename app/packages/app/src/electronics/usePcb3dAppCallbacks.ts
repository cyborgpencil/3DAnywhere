import { useCallback, useState } from 'react';
import type { ElectronicsProjectData, ProjectDocument } from '@3da/core';
import type {
  Pcb3dClearanceFinding,
  Pcb3dClearanceReport,
} from '../../../features/electronics-mode/src/model/pcb3dClearance';
import type { MechanicalSketchSource } from '../../../features/electronics-mode/src/model/sketchToPcb';
import type { AppRuntime } from '../runtime';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

function usePcb3dExportCallbacks(
  runtime: AppRuntime,
  projectName: string,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const onExportPcb3dStl = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        mod.exportPcb3dStlFile(data, projectName, showToast);
      });
    },
    [projectName, showToast],
  );
  const onExportPcb3dStep = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        void mod.exportPcb3dStepFile(runtime, data, projectName, showToast);
      });
    },
    [projectName, runtime, showToast],
  );
  return { onExportPcb3dStl, onExportPcb3dStep };
}

function usePcb3dClearanceCallbacks(
  runtime: AppRuntime,
  commitElectronics: (next: ElectronicsProjectData, label: string) => void,
  showToast: (text: string, tone?: 'success' | 'warn') => void,
) {
  const [clearanceReport, setClearanceReport] = useState<Pcb3dClearanceReport | null>(null);
  const [pcb3dFocusRefDes, setPcb3dFocusRefDes] = useState<string | null>(null);
  const onCreateEnclosureShell = useCallback(
    (data: ElectronicsProjectData, lidHeightAboveBoardMm: number) => {
      void loadElectronicsModeFeature().then((mod) => {
        const bodyId = mod.createLinkedEnclosureShellBody(
          runtime,
          data,
          lidHeightAboveBoardMm,
          showToast,
        );
        const linked = data.pcb3d.linkedEnclosureBodyIds.includes(bodyId)
          ? data.pcb3d.linkedEnclosureBodyIds
          : [...data.pcb3d.linkedEnclosureBodyIds, bodyId];
        commitElectronics(
          { ...data, pcb3d: { ...data.pcb3d, linkedEnclosureBodyIds: linked } },
          'Link enclosure shell to PCB',
        );
      });
    },
    [commitElectronics, runtime, showToast],
  );
  const onRunClearanceCheck = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        const all = mod.collectEnclosureBodies(runtime, runtime.store.getDocument());
        const report = mod.runEnclosureClearanceCheck(data, all);
        setClearanceReport(report);
        showToast(
          `Clearance: ${String(report.clashCount)} clash, ${String(report.warningCount)} warn`,
          report.clashCount > 0 ? 'warn' : 'success',
        );
      });
    },
    [runtime, showToast],
  );
  const onFocusClearanceFinding = useCallback((f: Pcb3dClearanceFinding) => {
    setPcb3dFocusRefDes(f.refDes);
  }, []);
  return {
    clearanceReport,
    pcb3dFocusRefDes,
    setPcb3dFocusRefDes,
    onCreateEnclosureShell,
    onRunClearanceCheck,
    onFocusClearanceFinding,
  };
}

/** Extracted lazy-loading 3D PCB & enclosure callbacks keeping `useElectronicsModeSession` small. */
export function usePcb3dAppCallbacks(args: {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly mechanicalSketches: readonly MechanicalSketchSource[];
  readonly commitElectronics: (next: ElectronicsProjectData, label: string) => void;
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
}) {
  const { runtime, doc, mechanicalSketches, commitElectronics, showToast } = args;
  const exports = usePcb3dExportCallbacks(runtime, doc.name, showToast);
  const clearance = usePcb3dClearanceCallbacks(runtime, commitElectronics, showToast);
  const onPush2dTo3d = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        commitElectronics(mod.pushPcb2dTo3d(data), 'Push 2D PCB to 3D');
        showToast('Synced 2D PCB → 3D view', 'success');
      });
    },
    [commitElectronics, showToast],
  );
  const onPull3dTo2d = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        const linked = data.pcb2d.linkedSketchId
          ? (mechanicalSketches.find((sk) => sk.id === data.pcb2d.linkedSketchId) ?? null)
          : null;
        commitElectronics(mod.pullPcb3dTo2d(data, { linkedSketch: linked }), 'Pull 3D PCB to 2D');
        showToast('Synced 3D PCB → 2D layout', 'success');
      });
    },
    [commitElectronics, mechanicalSketches, showToast],
  );
  return { ...clearance, onPush2dTo3d, onPull3dTo2d, ...exports };
}
