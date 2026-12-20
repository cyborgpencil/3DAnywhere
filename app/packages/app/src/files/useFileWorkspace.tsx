import { useEffect, useRef, useSyncExternalStore, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import { flushRuntimeAutosave } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import type { SvgShareBridge } from './fileChromeProps';
import { syncSvgContext } from './svgSession';
import { usePrintabilityCheck } from './usePrintabilityCheck';
import { useProjectFiles, type ProjectFilesWorkspace } from './useProjectFiles';
import { useSvgTransfer } from './useSvgTransfer';

const EMPTY_SOLIDS: readonly WorldSolidMesh[] = [];

/** Settings/Files commands plus desktop-only SVG import/export and printability check. */
export function useFileWorkspace(
  runtime: AppRuntime,
  showToast: ShowToast,
  selectedNodeId: string | null,
  mode: 'sketch' | 'part',
  onExtrudeSvgSketch?: (target: { readonly sketchId: NodeId; readonly fileName: string }) => void,
  clearToast?: () => void,
  solids?: readonly WorldSolidMesh[],
  onEnterPartMode?: () => void,
): ProjectFilesWorkspace {
  const svgBridgeRef = useRef<SvgShareBridge | undefined>(undefined);
  const files = useProjectFiles(runtime, showToast, clearToast, onEnterPartMode, svgBridgeRef);
  const printability = usePrintabilityCheck(solids ?? EMPTY_SOLIDS);
  const canvas = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const desktop = canvas.width >= 1000;
  const svg = useSvgTransfer(runtime, showToast, desktop, mode, selectedNodeId, onExtrudeSvgSketch);
  svgBridgeRef.current = {
    shareQuickSvg: svg.beginShareSvg,
    downloadQuickSvg: svg.beginDownloadQuickSvg,
    saveQuickSvgToDrive: svg.beginSaveQuickSvgToDrive,
    prepareQuickSvgFile: svg.prepareQuickSvgFile,
  };
  useEffect(() => {
    syncSvgContext({ partMode: mode === 'part', selectedNodeId, desktop });
  }, [desktop, mode, selectedNodeId]);
  const fileMenu = {
    ...files.fileMenu,
    ...(desktop ? { onImportSvg: svg.beginPicker } : {}),
    onExportSvg: svg.beginExport,
    onShareSvg: () => {
      void svg.beginShareSvg();
    },
    ...(printability.onToggle
      ? {
          printabilityCheckEnabled: printability.enabled,
          printabilitySummary: printability.summary,
          onTogglePrintabilityCheck: printability.onToggle,
        }
      : {}),
  };
  const chrome: ReactElement = (
    <PanelErrorBoundary
      boundaryId="files-dialogs"
      panelLabel="Files"
      placement="overlay"
      onFlushAutosave={() => flushRuntimeAutosave(runtime)}
    >
      {files.chrome}
      {svg.chrome}
    </PanelErrorBoundary>
  );
  return { fileMenu, chrome, printabilityOverlay: printability.overlay };
}
