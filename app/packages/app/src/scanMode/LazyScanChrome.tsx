import { Suspense, lazy, type ReactElement } from 'react';
import type { NodeId, ScanCropBoxMm, ScanNode, ScanUnit } from '@3da/core';
import type {
  ScanCleanupChromeProps,
  ScanImportFileEntry,
  ScanReconstructOptions,
  ScanSliceOptions,
  ScanToolId,
} from './scanModeFeature';
import { loadScanModeFeature } from './scanModeLoader';

const LazyImport = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanImportPanel })),
);
const LazyLayers = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanLayersPanel })),
);
const LazySelect = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanSelectPanel })),
);
const LazyCropClean = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanCropCleanPanel })),
);
const LazyRepair = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanRepairPanel })),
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
  readonly scans: readonly ScanNode[];
  readonly referenceVisibleInPart: boolean;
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
  readonly onImportBytes: (
    fileName: string,
    bytes: Uint8Array,
    units: ScanUnit,
    scaleFactor?: number,
  ) => void;
  readonly onImportFiles: (
    files: readonly ScanImportFileEntry[],
    units: ScanUnit,
    scaleFactor: number,
  ) => void;
  readonly onConfirmUnitsAndScale: (units: ScanUnit, scaleFactor: number) => void;
  readonly onImportSample: (units: ScanUnit) => void;
  readonly onSelectScan: (scanId: NodeId) => void;
  readonly onToggleScanVisible: (scanId: NodeId) => void;
  readonly onToggleScanLock: (scanId: NodeId) => void;
  readonly onChangeScanColor: (scanId: NodeId, colorHex: string) => void;
  readonly onChangeScanOpacity: (scanId: NodeId, opacity: number) => void;
  readonly onIsolateScan: (scanId: NodeId) => void;
  readonly onShowAllScans: () => void;
  readonly onToggleReferenceVisibleInPart: (visible: boolean) => void;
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
  readonly cleanup: ScanCleanupChromeProps;
};

function renderScanCleanupBody(props: LazyScanChromeProps, scan: ScanNode): ReactElement | null {
  const c = props.cleanup;
  if (props.activeTool === 'select') {
    return (
      <LazySelect
        scan={scan}
        mode={c.selectMode}
        op={c.selectOp}
        visibleOnly={c.selectVisibleOnly}
        angleDeg={c.selectAngleDeg}
        radiusMm={c.selectRadiusMm}
        selectedCount={c.selectedCount}
        hiddenCount={c.hiddenCount}
        busy={props.busy}
        onChangeMode={c.onChangeSelectMode}
        onChangeOp={c.onChangeSelectOp}
        onChangeVisibleOnly={c.onChangeSelectVisibleOnly}
        onChangeAngleDeg={c.onChangeSelectAngleDeg}
        onChangeRadiusMm={c.onChangeSelectRadiusMm}
        onSeedCenter={c.onSeedSelectCenter}
        onSeedLargest={c.onSeedSelectLargest}
        onSeedSmallPieces={c.onSeedSelectSmallPieces}
        onGrow={c.onGrowSelection}
        onShrink={c.onShrinkSelection}
        onInvert={c.onInvertSelection}
        onHide={c.onHideSelection}
        onIsolate={c.onIsolateSelection}
        onShowAll={c.onShowAllTriangles}
        onClear={c.onClearSelection}
        onSaveSet={c.onSaveSelectionSet}
        onDeleteSelected={c.onDeleteSelectedTriangles}
        onClose={props.onClose}
      />
    );
  }
  if (props.activeTool === 'repair') {
    return (
      <LazyRepair
        scan={scan}
        report={c.repairReport}
        maxHoleEdges={c.maxHoleEdges}
        smoothIterations={c.smoothIterations}
        busy={props.busy}
        onAnalyze={c.onAnalyzeRepair}
        onChangeMaxHoleEdges={c.onChangeMaxHoleEdges}
        onFillSmallHoles={c.onFillSmallHoles}
        onFillSingleHole={c.onFillSingleHole}
        onFixNormals={c.onFixNormals}
        onChangeSmoothIterations={c.onChangeSmoothIterations}
        onApplySmooth={c.onApplySmooth}
        onClose={props.onClose}
      />
    );
  }
  return null;
}

function renderScanToolBody(props: LazyScanChromeProps, scan: ScanNode): ReactElement | null {
  const cleanupBody = renderScanCleanupBody(props, scan);
  if (cleanupBody) return cleanupBody;
  const c = props.cleanup;
  if ((props.activeTool === 'crop' || props.activeTool === 'clean') && props.cropBox) {
    return (
      <LazyCropClean
        mode={props.activeTool}
        scan={scan}
        cropBox={props.cropBox}
        sigma={props.sigma}
        clipState={c.clipState}
        fragMaxTris={c.fragMaxTris}
        fragPreviewCount={c.fragPreviewCount}
        busy={props.busy}
        onChangeMode={props.onSwitchTool}
        onChangeCropBox={props.onChangeCropBox}
        onChangeSigma={props.onChangeSigma}
        onChangeClipState={c.onChangeClipState}
        onApplyClipPlane={c.onApplyClipPlane}
        onChangeFragMaxTris={c.onChangeFragMaxTris}
        onPreviewFragments={c.onPreviewFragments}
        onRemoveFragments={c.onRemoveFragments}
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
        preset={c.decimatePreset}
        toleranceMm={c.decimateToleranceMm}
        deviation={c.decimateDeviation}
        previewTris={c.decimatePreviewTris}
        busy={props.busy}
        progressPct={props.progressPct}
        onChangeMode={props.onSwitchTool}
        onChangeTargetCount={props.onChangeDecimateTarget}
        onChangeTargetEdgeMm={props.onChangeRemeshEdgeMm}
        onSelectPreset={c.onSelectDecimatePreset}
        onChangeToleranceMm={c.onChangeDecimateToleranceMm}
        onPreview={c.onPreviewDecimate}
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
          onImportFiles={props.onImportFiles}
          onConfirmUnitsAndScale={props.onConfirmUnitsAndScale}
          onImportSample={props.onImportSample}
          onCancelJob={props.onCancelJob}
          onClose={props.onClose}
        />
      </Suspense>
    );
  }
  if (props.activeTool === 'layers') {
    return (
      <Suspense fallback={null}>
        <LazyLayers
          scans={props.scans}
          activeScanId={props.activeScan?.id ?? null}
          referenceVisibleInPart={props.referenceVisibleInPart}
          onSelectScan={props.onSelectScan}
          onToggleVisible={props.onToggleScanVisible}
          onToggleLock={props.onToggleScanLock}
          onChangeColor={props.onChangeScanColor}
          onChangeOpacity={props.onChangeScanOpacity}
          onIsolateScan={props.onIsolateScan}
          onShowAllScans={props.onShowAllScans}
          onToggleReferenceVisibleInPart={props.onToggleReferenceVisibleInPart}
          onOpenImport={() => {
            props.onSwitchTool('import');
          }}
          onClose={props.onClose}
        />
      </Suspense>
    );
  }
  if (!props.activeScan) return null;
  return <Suspense fallback={null}>{renderScanToolBody(props, props.activeScan)}</Suspense>;
}
