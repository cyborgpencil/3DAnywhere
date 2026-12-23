import { useCallback } from 'react';
import type { ElectronicsProjectData, ProjectDocument } from '@3da/core';
import type {
  PcbCamHandoffSpec,
  PcbCamProfileId,
} from '../../../features/electronics-mode/src/model/pcbCamHandoff';
import { loadElectronicsModeFeature } from './electronicsModeLoader';

type MfgToast = (text: string, tone?: 'success' | 'warn') => void;

function useMfgDrawingCallbacks(docName: string, showToast: MfgToast) {
  const onExportDrawingsSvg = useCallback(
    (data: ElectronicsProjectData, variantId?: string) => {
      void loadElectronicsModeFeature().then((mod) => {
        const names = mod.exportDrawingsSvgFiles(data, docName, variantId);
        showToast(`Exported ${String(names.length)} SVG drawings`, 'success');
      });
    },
    [docName, showToast],
  );
  const onExportDrawingsPdf = useCallback(
    (data: ElectronicsProjectData, variantId?: string) => {
      void loadElectronicsModeFeature().then((mod) => {
        const fileName = mod.exportDrawingsPdfFile(data, docName, variantId);
        showToast(`Exported ${fileName}`, 'success');
      });
    },
    [docName, showToast],
  );
  return { onExportDrawingsSvg, onExportDrawingsPdf };
}

/** Lazy-loading manufacturing export & CAM handoff callbacks keeping initial-load JS flat. */
export function usePcbMfgAppCallbacks(args: {
  readonly doc: ProjectDocument;
  readonly onSendPcbToCam?: ((spec: PcbCamHandoffSpec) => void) | undefined;
  readonly showToast: MfgToast;
}) {
  const { doc, onSendPcbToCam, showToast } = args;
  const drawings = useMfgDrawingCallbacks(doc.name, showToast);

  const onExportGerberZip = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        const res = mod.exportGerberExcellonZipFile(data, doc.name);
        showToast(
          `Exported ${res.fileName} (${String(res.fileCount)} files, ${String(res.bytes)} B)`,
          'success',
        );
      });
    },
    [doc.name, showToast],
  );
  const onExportBomCsv = useCallback(
    (data: ElectronicsProjectData, variantId?: string) => {
      void loadElectronicsModeFeature().then((mod) => {
        showToast(`Exported ${mod.exportBomCsvFile(data, doc.name, variantId)}`, 'success');
      });
    },
    [doc.name, showToast],
  );
  const onExportCplCsv = useCallback(
    (data: ElectronicsProjectData, side: 'top' | 'bottom', variantId?: string) => {
      void loadElectronicsModeFeature().then((mod) => {
        showToast(`Exported ${mod.exportCplCsvFile(data, doc.name, side, variantId)}`, 'success');
      });
    },
    [doc.name, showToast],
  );
  const onExportOdbZip = useCallback(
    (data: ElectronicsProjectData) => {
      void loadElectronicsModeFeature().then((mod) => {
        const res = mod.exportOdbPlusPlusZipFile(data, doc.name);
        showToast(
          `Exported ${res.fileName} (${String(res.fileCount)} entries, ${String(res.bytes)} B)`,
          'success',
        );
      });
    },
    [doc.name, showToast],
  );
  const onTriggerSendPcbToCam = useCallback(
    (
      data: ElectronicsProjectData,
      opts: {
        readonly profileId: PcbCamProfileId;
        readonly side: 'top' | 'bottom';
        readonly cutDepthMm?: number | undefined;
        readonly isolationPasses?: number | undefined;
      },
    ) => {
      void loadElectronicsModeFeature().then((mod) => {
        const spec = mod.buildPcbCamHandoffSpec(data, opts);
        if (onSendPcbToCam) onSendPcbToCam(spec);
        else showToast(`CAM spec ready for ${spec.profile.label}`);
      });
    },
    [onSendPcbToCam, showToast],
  );

  return {
    onExportGerberZip,
    onExportOdbZip,
    onExportBomCsv,
    onExportCplCsv,
    ...drawings,
    onSendPcbToCam: onTriggerSendPcbToCam,
  };
}
