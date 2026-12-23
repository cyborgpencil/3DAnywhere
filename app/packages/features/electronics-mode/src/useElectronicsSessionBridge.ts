import { useMemo } from 'react';
import type {
  ElectronicsProjectData,
  ElectronicsSimulationConfig,
  Pcb3dOverlaySpec,
} from '@3da/core';
import type { Pcb3dClearanceFinding } from './model/pcb3dClearance';
import type { ElectronicsFeatureSessionDeps } from './useElectronicsSessionTypes';

function buildMfgAndLibBridge(
  deps: ElectronicsFeatureSessionDeps,
  dataRef: { readonly current: ElectronicsProjectData },
) {
  return {
    onExportGerberZip: () => {
      deps.onExportGerberZip?.(dataRef.current);
    },
    onExportOdbZip: () => {
      deps.onExportOdbZip?.(dataRef.current);
    },
    onExportBomCsv: (variantId?: string) => {
      deps.onExportBomCsv?.(dataRef.current, variantId);
    },
    onExportCplCsv: (side: 'top' | 'bottom', variantId?: string) => {
      deps.onExportCplCsv?.(dataRef.current, side, variantId);
    },
    onExportDrawingsSvg: (variantId?: string) => {
      deps.onExportDrawingsSvg?.(dataRef.current, variantId);
    },
    onExportDrawingsPdf: (variantId?: string) => {
      deps.onExportDrawingsPdf?.(dataRef.current, variantId);
    },
    onSendPcbToCam: (opts: {
      readonly profileId: 'carvera-air' | 'cncest-3040';
      readonly side: 'top' | 'bottom';
      readonly cutDepthMm?: number | undefined;
      readonly isolationPasses?: number | undefined;
    }) => {
      deps.onSendPcbToCam?.(dataRef.current, opts);
    },
    autorouterStatus: deps.autorouterStatus ?? null,
    autorouterRunning: deps.autorouterRunning ?? false,
    onRunAutorouter: (
      options: Parameters<NonNullable<ElectronicsFeatureSessionDeps['onRunAutorouter']>>[1],
    ) => {
      deps.onRunAutorouter?.(dataRef.current, options);
    },
    onCancelAutorouter: () => {
      deps.onCancelAutorouter?.();
    },
    onExportUsedLibraryJson: () => {
      deps.onExportUsedLibraryJson?.(dataRef.current);
    },
    onImportLibraryFile: (fileName: string, content: string) => {
      deps.onImportLibraryFile?.(dataRef.current, fileName, content);
    },
    onImportFootprint3dModel: (
      fileName: string,
      bytes: Uint8Array,
      onAttached: Parameters<
        NonNullable<ElectronicsFeatureSessionDeps['onImportFootprint3dModel']>
      >[2],
    ) => {
      deps.onImportFootprint3dModel?.(fileName, bytes, onAttached);
    },
    spiceResult: deps.spiceResult ?? null,
    spiceRunning: deps.spiceRunning ?? false,
    spiceStatus: deps.spiceStatus ?? null,
    onRunSpiceSim: (config: ElectronicsSimulationConfig) => {
      deps.onRunSpiceSim?.(dataRef.current, config);
    },
    onCancelSpiceSim: () => {
      deps.onCancelSpiceSim?.();
    },
  };
}

/** Bridges app-owned 3D, Mfg, Autorouter, Library, and SPICE callbacks into `ElectronicsChromeProps`. */
export function usePcb3dSessionBridge(
  deps: ElectronicsFeatureSessionDeps,
  dataRef: { readonly current: ElectronicsProjectData },
  setPcb3dOverlay: (spec: Pcb3dOverlaySpec | null) => void,
) {
  return useMemo(
    () => ({
      enclosureBodies: deps.enclosureBodies ?? [],
      clearanceReport: deps.clearanceReport ?? null,
      pcb3dFocusRefDes: deps.pcb3dFocusRefDes ?? null,
      onPcb3dOverlayChange: setPcb3dOverlay,
      onPush2dTo3d: () => {
        deps.onPush2dTo3d?.(dataRef.current);
      },
      onPull3dTo2d: () => {
        deps.onPull3dTo2d?.(dataRef.current);
      },
      onCreateEnclosureShell: (lidH: number) => {
        deps.onCreateEnclosureShell?.(dataRef.current, lidH);
      },
      onRunClearanceCheck: () => {
        deps.onRunClearanceCheck?.(dataRef.current);
      },
      onFocusClearanceFinding: (finding: Pcb3dClearanceFinding) => {
        deps.onFocusClearanceFinding?.(finding);
      },
      onExportPcb3dStl: () => {
        deps.onExportPcb3dStl?.(dataRef.current);
      },
      onExportPcb3dStep: () => {
        deps.onExportPcb3dStep?.(dataRef.current);
      },
      renderClashOverlay: () => deps.renderClashOverlay?.() ?? null,
      ...buildMfgAndLibBridge(deps, dataRef),
    }),
    [dataRef, deps, setPcb3dOverlay],
  );
}
