import { Suspense, lazy, type ReactElement } from 'react';
import type { ScanCropBoxMm, ScanNode, ScanUnit } from '@3da/core';
import type { ScanReconstructOptions, ScanSliceOptions, ScanToolId } from './scanModeFeature';
import { loadScanModeFeature } from './scanModeLoader';

const LazyImport = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanImportPanel })),
);
const LazyCropClean = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanCropCleanPanel })),
);
const LazyDecimate = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanDecimatePanel })),
);
const LazyReconstruct = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanReconstructPanel })),
);
const LazySlice = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanSlicePanel })),
);

export type LazyScanChromeProps = {
  readonly activeTool: ScanToolId | null;
  readonly activeScan: ScanNode | null;
  readonly cropBox: ScanCropBoxMm | null;
  readonly sigma: number;
  readonly decimateTarget: number;
  readonly remeshEdgeMm: number;
  readonly reconOpts: ScanReconstructOptions;
  readonly sliceOpts: ScanSliceOptions;
  readonly sliceLoopCount: number;
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly onImportBytes: (fileName: string, bytes: Uint8Array, units: ScanUnit) => void;
  readonly onImportSample: (units: ScanUnit) => void;
  readonly onSwitchTool: (tool: ScanToolId) => void;
  readonly onChangeCropBox: (box: ScanCropBoxMm) => void;
  readonly onChangeSigma: (sigma: number) => void;
  readonly onResetCropBox: () => void;
  readonly onApplyCrop: () => void;
  readonly onApplyClean: () => void;
  readonly onChangeDecimateTarget: (v: number) => void;
  readonly onChangeRemeshEdgeMm: (v: number) => void;
  readonly onApplyDecimateOrRemesh: () => void;
  readonly onChangeReconOpts: (opts: ScanReconstructOptions) => void;
  readonly onApplyReconstruct: () => void;
  readonly onChangeSliceOpts: (opts: ScanSliceOptions) => void;
  readonly onSendSliceToSketch: () => void;
  readonly onCancelJob: () => void;
  readonly onClose: () => void;
};

function renderScanToolBody(props: LazyScanChromeProps, scan: ScanNode): ReactElement | null {
  if ((props.activeTool === 'crop' || props.activeTool === 'clean') && props.cropBox) {
    return (
      <LazyCropClean
        mode={props.activeTool}
        scan={scan}
        cropBox={props.cropBox}
        sigma={props.sigma}
        busy={props.busy}
        onChangeMode={props.onSwitchTool}
        onChangeCropBox={props.onChangeCropBox}
        onChangeSigma={props.onChangeSigma}
        onResetBox={props.onResetCropBox}
        onApplyCrop={props.onApplyCrop}
        onApplyClean={props.onApplyClean}
        onClose={props.onClose}
      />
    );
  }
  if (props.activeTool === 'decimate' || props.activeTool === 'remesh') {
    return (
      <LazyDecimate
        mode={props.activeTool}
        scan={scan}
        targetCount={props.decimateTarget}
        targetEdgeMm={props.remeshEdgeMm}
        busy={props.busy}
        progressPct={props.progressPct}
        onChangeMode={props.onSwitchTool}
        onChangeTargetCount={props.onChangeDecimateTarget}
        onChangeTargetEdgeMm={props.onChangeRemeshEdgeMm}
        onApply={props.onApplyDecimateOrRemesh}
        onCancelJob={props.onCancelJob}
        onClose={props.onClose}
      />
    );
  }
  if (props.activeTool === 'reconstruct') {
    return (
      <LazyReconstruct
        scan={scan}
        options={props.reconOpts}
        busy={props.busy}
        progressPct={props.progressPct}
        onChangeOptions={props.onChangeReconOpts}
        onApply={props.onApplyReconstruct}
        onCancelJob={props.onCancelJob}
        onClose={props.onClose}
      />
    );
  }
  return (
    <LazySlice
      options={props.sliceOpts}
      loopCount={props.sliceLoopCount}
      onChangeOptions={props.onChangeSliceOpts}
      onSendToSketch={props.onSendSliceToSketch}
      onClose={props.onClose}
    />
  );
}

export function LazyScanChrome(props: LazyScanChromeProps): ReactElement | null {
  if (!props.activeTool) return null;
  if (props.activeTool === 'import') {
    return (
      <Suspense fallback={null}>
        <LazyImport
          activeScan={props.activeScan}
          busy={props.busy}
          progressPct={props.progressPct}
          error={props.error}
          onImportBytes={props.onImportBytes}
          onImportSample={props.onImportSample}
          onCancelJob={props.onCancelJob}
          onClose={props.onClose}
        />
      </Suspense>
    );
  }
  if (!props.activeScan) return null;
  return <Suspense fallback={null}>{renderScanToolBody(props, props.activeScan)}</Suspense>;
}
