import { useCallback } from 'react';
import type { CustomFootprintModel3D, ElectronicsProjectData } from '@3da/core';
import { downloadFile } from '@3da/io';
import type { AppRuntime } from '../runtime';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

type LibToast = (text: string, tone?: 'success' | 'warn') => void;

function dispatchLibraryImport(
  mod: Awaited<ReturnType<typeof loadElectronicsModeFeature>>,
  data: ElectronicsProjectData,
  fileName: string,
  content: string,
  commitElectronics: (next: ElectronicsProjectData, label: string) => void,
  showToast: LibToast,
): void {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.sch')) {
    const res = mod.importEagleSch(content, data);
    commitElectronics(res.data, `Import ${fileName}`);
    showToast(res.summary, 'success');
    return;
  }
  if (lower.endsWith('.brd')) {
    const res = mod.importEagleBrd(content, data);
    commitElectronics(res.data, `Import ${fileName}`);
    showToast(res.summary, 'success');
    return;
  }
  if (lower.endsWith('.kicad_sym')) {
    const res = mod.importKiCadSym(content, data);
    commitElectronics(res.data, `Import ${fileName}`);
    showToast(res.summary, 'success');
    return;
  }
  if (lower.endsWith('.kicad_mod')) {
    const res = mod.importKiCadMod(content, data);
    commitElectronics(res.data, `Import ${fileName}`);
    showToast(res.summary, 'success');
    return;
  }
  if (lower.endsWith('.kicad_pcb')) {
    const res = mod.importKiCadPcb(content, data);
    commitElectronics(res.data, `Import ${fileName}`);
    showToast(res.summary, 'success');
    return;
  }
  const parts = mod.parseImportedLibraryJson(content);
  let next = data;
  for (const p of parts) next = mod.upsertCustomLibraryPart(next, p);
  commitElectronics(next, `Import ${fileName}`);
  showToast(`Imported ${String(parts.length)} custom part(s)`, 'success');
}

/** Lazy-loading callbacks for Library JSON export, EAGLE/KiCad import, and per-footprint STEP/GLB import. */
export function useElectronicsLibraryCallbacks(args: {
  readonly runtime: AppRuntime;
  readonly projectName: string;
  readonly commitElectronics: (next: ElectronicsProjectData, label: string) => void;
  readonly showToast: LibToast;
}) {
  const { runtime, projectName, commitElectronics, showToast } = args;

  const onExportUsedLibraryJson = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        const bundle = mod.exportUsedPartsLibrary(data);
        const stem = projectName.trim().replace(/[^a-zA-Z0-9_-]/g, '-') || 'electronics';
        const fileName = `${stem}.3dalib.json`;
        downloadFile(
          new File([JSON.stringify(bundle, null, 2)], fileName, {
            type: 'application/json;charset=utf-8',
          }),
        );
        showToast(`Exported ${String(bundle.parts.length)} part(s) to ${fileName}`, 'success');
      });
    },
    [projectName, showToast],
  );

  const onImportLibraryFile = useCallback(
    (data: ElectronicsProjectData, fileName: string, content: string) => {
      void loadElectronicsModeFeature().then((mod) => {
        try {
          dispatchLibraryImport(mod, data, fileName, content, commitElectronics, showToast);
        } catch (err) {
          showToast(`Import failed: ${err instanceof Error ? err.message : String(err)}`, 'warn');
        }
      });
    },
    [commitElectronics, showToast],
  );

  const onImportFootprint3dModel = useCallback(
    (fileName: string, bytes: Uint8Array, onAttached: (model: CustomFootprintModel3D) => void) => {
      void loadElectronicsModeFeature().then(async (mod) => {
        try {
          const res = await mod.importFootprint3dModel(runtime, fileName, bytes);
          onAttached(res.model);
          showToast(
            `Attached ${res.model.fileName} (${String(res.triangleCount)} tris)`,
            'success',
          );
        } catch (err) {
          showToast(
            `3D model import failed: ${err instanceof Error ? err.message : String(err)}`,
            'warn',
          );
        }
      });
    },
    [runtime, showToast],
  );

  return { onExportUsedLibraryJson, onImportLibraryFile, onImportFootprint3dModel };
}
