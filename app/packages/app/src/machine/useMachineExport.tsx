import { useCallback, useState, type ReactElement } from 'react';
import {
  getSketchNode,
  type CameraState,
  type NodeId,
  type ProjectDocument,
  type SketchNode,
} from '@3da/core';
import type { ViewportRect } from '@3da/ui';
import type { ShowToast } from '../files/projectFileActions';
import type { AppRuntime } from '../runtime';
import { LazyExportMachineChrome } from './LazyExportMachineChrome';
import { loadMachineExportFeature } from './machineExportLoader';

function resolveTargetSketch(
  doc: ProjectDocument,
  selectedNodeId: NodeId | null,
): SketchNode | null {
  if (selectedNodeId) {
    const selected = getSketchNode(doc, selectedNodeId);
    if (selected) return selected;
  }
  if (doc.activeSketchId) {
    return getSketchNode(doc, doc.activeSketchId) ?? null;
  }
  return null;
}

export type MachineExportSession = {
  readonly open: boolean;
  readonly openExportMachine: () => void;
  readonly closeExportMachine: () => void;
  readonly chrome: ReactElement | null;
};

/** State and lazy chrome for Files › Export for machine…. */
export function useMachineExport(
  runtime: AppRuntime,
  doc: ProjectDocument,
  camera: CameraState,
  viewport: ViewportRect,
  selectedNodeId: NodeId | null,
  showToast: ShowToast,
  onBeforeOpen?: () => void,
): MachineExportSession {
  const [open, setOpen] = useState(false);

  const openExportMachine = useCallback(() => {
    const target = resolveTargetSketch(runtime.store.getDocument(), selectedNodeId);
    if (!target) {
      showToast('Open a sketch before exporting for machine.', 'warn');
      return;
    }
    void loadMachineExportFeature().catch(() => undefined);
    onBeforeOpen?.();
    setOpen(true);
  }, [onBeforeOpen, runtime, selectedNodeId, showToast]);

  const closeExportMachine = useCallback(() => {
    setOpen(false);
  }, []);

  const targetSketch = open ? resolveTargetSketch(doc, selectedNodeId) : null;
  const chrome =
    open && targetSketch ? (
      <LazyExportMachineChrome
        runtime={runtime}
        doc={doc}
        sketch={targetSketch}
        camera={camera}
        viewport={viewport}
        showToast={showToast}
        onClose={closeExportMachine}
      />
    ) : null;

  return {
    open,
    openExportMachine,
    closeExportMachine,
    chrome,
  };
}
