import { useEffect, useSyncExternalStore, type ReactElement } from 'react';
import type { NodeId } from '@3da/core';
import type { AppRuntime } from '../runtime';
import type { ShowToast } from './projectFileActions';
import { syncSvgContext } from './svgSession';
import { useProjectFiles, type ProjectFilesWorkspace } from './useProjectFiles';
import { useSvgTransfer } from './useSvgTransfer';

/** Settings/Files commands plus desktop-only SVG import and export. */
export function useFileWorkspace(
  runtime: AppRuntime,
  showToast: ShowToast,
  selectedNodeId: string | null,
  mode: 'sketch' | 'part',
  onExtrudeSvgSketch?: (target: { readonly sketchId: NodeId; readonly fileName: string }) => void,
  clearToast?: () => void,
): ProjectFilesWorkspace {
  const files = useProjectFiles(runtime, showToast, clearToast);
  const canvas = useSyncExternalStore(runtime.subscribeCanvasSize, runtime.getCanvasSize);
  const desktop = canvas.width >= 1000;
  const svg = useSvgTransfer(runtime, showToast, desktop, mode, selectedNodeId, onExtrudeSvgSketch);
  useEffect(() => {
    syncSvgContext({ partMode: mode === 'part', selectedNodeId, desktop });
  }, [desktop, mode, selectedNodeId]);
  const fileMenu = {
    ...files.fileMenu,
    ...(desktop ? { onImportSvg: svg.beginPicker } : {}),
    onExportSvg: svg.beginExport,
    onShareSvg: svg.beginShareSvg,
  };
  const chrome: ReactElement = (
    <>
      {files.chrome}
      {svg.chrome}
    </>
  );
  return { fileMenu, chrome };
}
