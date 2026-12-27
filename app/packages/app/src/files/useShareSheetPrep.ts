import { useEffect, useRef } from 'react';
import type { ShareSheetTarget } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import {
  prepareShareSheetPayload,
  type PreparedShareEntry,
  type SvgShareBridge,
} from './fileChromeProps';
import { closeCustomShareSheet } from './exportShareService';
import { loadFileTransfer } from './fileTransferLoader';
import { loadSvgFeature } from './svgLoader';

/** Preloads transfer/SVG chunks and pre-builds the Share choices sheet target File + .txt wrap. */
export function useShareSheetPrep(args: {
  readonly runtime: AppRuntime;
  readonly shareSheetTarget: ShareSheetTarget | null;
  readonly setShareSheetTarget: (target: ShareSheetTarget | null) => void;
  readonly layFlatExport: boolean;
  readonly preserveAssemblyExport: boolean;
  readonly includeReferenceScans?: boolean | undefined;
  readonly docId: string;
  readonly svgShareBridgeRef?: { readonly current: SvgShareBridge | undefined } | undefined;
}) {
  const {
    runtime,
    shareSheetTarget,
    setShareSheetTarget,
    layFlatExport,
    preserveAssemblyExport,
    docId,
    svgShareBridgeRef,
  } = args;
  const includeReferenceScans = args.includeReferenceScans ?? false;
  const preparedShareRef = useRef<PreparedShareEntry | null>(null);
  useEffect(() => {
    if (shareSheetTarget === null) {
      preparedShareRef.current = null;
      return undefined;
    }
    let active = true;
    void prepareShareSheetPayload({
      runtime,
      target: shareSheetTarget,
      layFlatExport,
      preserveAssemblyExport,
      includeReferenceScans,
      svgShareBridgeRef,
      preparedShareRef,
      isActive: () => active,
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [
    runtime,
    shareSheetTarget,
    layFlatExport,
    preserveAssemblyExport,
    includeReferenceScans,
    docId,
    svgShareBridgeRef,
  ]);
  const onOpenShareSheet = (target: ShareSheetTarget = 'project'): void => {
    closeCustomShareSheet();
    void loadFileTransfer()
      .then((mod) => {
        mod.prewarmStepExport(runtime);
      })
      .catch(() => undefined);
    void loadSvgFeature().catch(() => undefined);
    void prepareShareSheetPayload({
      runtime,
      target,
      layFlatExport,
      preserveAssemblyExport,
      includeReferenceScans,
      svgShareBridgeRef,
      preparedShareRef,
    }).catch(() => undefined);
    setShareSheetTarget(target);
  };
  return { preparedShareRef, onOpenShareSheet };
}
