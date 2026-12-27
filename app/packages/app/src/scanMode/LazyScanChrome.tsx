import { Suspense, lazy, type ReactElement } from 'react';
import type { ScanNode } from '@3da/core';
import type { ScanChromeRenderProps } from '../../../features/scan-mode/src/scanSessionBridge';
import { ScanAlignMeasureOverlay } from './ScanAlignMeasureOverlay';
import { ScanSolidsOverlay } from './ScanSolidsOverlay';
import { ScanAnalysisOverlay } from './ScanAnalysisOverlay';
import { ScanMeshOpsOverlay } from './ScanMeshOpsOverlay';
import { ScanValidationOverlay } from './ScanValidationOverlay';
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
const LazyAlign = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanAlignPanel })),
);
const LazyMeasure = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanMeasurePanel })),
);
const LazyRegister = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanRegisterPanel })),
);
const LazyPrimitives = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanPrimitivesPanel })),
);
const LazySketchFit = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanSketchFitPanel })),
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
const LazySketch3d = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanSketch3dPanel })),
);
const LazySurface = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanSurfacePanel })),
);
const LazySolids = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanSolidsPanel })),
);
const LazyHybridBool = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanHybridBooleanPanel })),
);
const LazyAnalyze = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanAnalysisPanel })),
);
const LazyValidate = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanValidateExportPanel })),
);
const LazyMeshOps = lazy(() =>
  loadScanModeFeature().then((mod) => ({ default: mod.ScanMeshOpsPanel })),
);

export type LazyScanChromeProps = ScanChromeRenderProps;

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

function renderScanAlignMeasureBody(props: LazyScanChromeProps): ReactElement | null {
  if (props.activeTool === 'align' && props.alignPanelProps) {
    return <LazyAlign {...props.alignPanelProps} />;
  }
  if (props.activeTool === 'register' && props.registerPanelProps) {
    return <LazyRegister {...props.registerPanelProps} />;
  }
  if (props.activeTool === 'primitives' && props.primitivesPanelProps) {
    return <LazyPrimitives {...props.primitivesPanelProps} />;
  }
  if (props.activeTool === 'sketch-fit' && props.sketchFitPanelProps) {
    return <LazySketchFit {...props.sketchFitPanelProps} />;
  }
  if (props.activeTool === 'measure' && props.measurePanelProps) {
    return <LazyMeasure {...props.measurePanelProps} />;
  }
  if (props.activeTool === 'sketch-3d' && props.sketch3dPanelProps) {
    return <LazySketch3d {...props.sketch3dPanelProps} />;
  }
  if (props.activeTool === 'surface' && props.surfacePanelProps) {
    return <LazySurface {...props.surfacePanelProps} />;
  }
  if (props.activeTool === 'analyze' && props.analysisPanelProps) {
    return <LazyAnalyze {...props.analysisPanelProps} />;
  }
  if (props.activeTool === 'mesh-ops' && props.meshOpsPanelProps) {
    return <LazyMeshOps {...props.meshOpsPanelProps} />;
  }
  return null;
}

function renderScanReconSliceBody(props: LazyScanChromeProps, scan: ScanNode): ReactElement | null {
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
  if (props.activeTool === 'slice') {
    return (
      <LazySlice
        options={props.sliceOpts}
        loopCount={props.sliceLoopCount}
        onChangeOptions={props.onChangeSliceOpts}
        onSendToSketch={props.onSendSliceToSketch}
        onClose={props.onClose}
        {...(props.sliceExtraProps ?? {})}
      />
    );
  }
  return null;
}

function renderScanToolBody(props: LazyScanChromeProps): ReactElement | null {
  if (props.activeTool === 'solids' && props.solidsPanelProps) {
    return <LazySolids {...props.solidsPanelProps} />;
  }
  if (props.activeTool === 'hybrid-boolean' && props.hybridBooleanPanelProps) {
    return <LazyHybridBool {...props.hybridBooleanPanelProps} />;
  }
  if (props.activeTool === 'validate' && props.validatePanelProps) {
    return <LazyValidate {...props.validatePanelProps} />;
  }
  const scan = props.activeScan;
  if (!scan) return null;
  const subBody = renderScanCleanupBody(props, scan) ?? renderScanAlignMeasureBody(props);
  if (subBody) return subBody;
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
  return renderScanReconSliceBody(props, scan);
}

function renderScanOverlays(props: LazyScanChromeProps): ReactElement {
  const showOverlay =
    props.overlayState &&
    (props.overlayState.pinnedMeasures.length > 0 ||
      props.activeTool === 'align' ||
      props.activeTool === 'register' ||
      props.activeTool === 'primitives' ||
      props.activeTool === 'sketch-fit' ||
      props.activeTool === 'measure' ||
      props.activeTool === 'slice' ||
      (props.activeTool === 'analyze' && Boolean(props.analysisOverlayState?.probeActive)) ||
      (props.activeTool === 'solids' && props.overlayState.pickingActive));
  const analysisOverlay =
    props.analysisOverlayState &&
    (props.analysisOverlayState.pins.length > 0 ||
      props.analysisOverlayState.cutHandle !== null ||
      Boolean(props.analysisOverlayState.directionHandle)) ? (
      <ScanAnalysisOverlay
        state={props.analysisOverlayState}
        onDragCutOffset={props.onDragAnalysisCutOffset ?? (() => undefined)}
      />
    ) : null;
  const validationOverlay =
    props.validationOverlayState && props.validationOverlayState.issues.length > 0 ? (
      <ScanValidationOverlay
        state={props.validationOverlayState}
        onZoomToIssue={props.onZoomToValidationIssue ?? (() => undefined)}
      />
    ) : null;
  const meshOpsOverlay =
    props.meshOpsOverlayState && props.meshOpsOverlayState.anchors.length > 0 ? (
      <ScanMeshOpsOverlay
        state={props.meshOpsOverlayState}
        onRemoveAnchor={props.onRemoveMeshOpsAnchor ?? (() => undefined)}
      />
    ) : null;
  return (
    <>
      {showOverlay ? (
        <ScanAlignMeasureOverlay
          state={props.overlayState}
          onPickRay={props.onPickViewportRay ?? (() => undefined)}
          onDragSliceOffset={props.onDragSliceOffset ?? (() => undefined)}
        />
      ) : null}
      {analysisOverlay}
      {validationOverlay}
      {meshOpsOverlay}
      <ScanSolidsOverlay />
    </>
  );
}

export function LazyScanChrome(props: LazyScanChromeProps): ReactElement | null {
  const overlay = renderScanOverlays(props);

  if (!props.activeTool) return overlay;
  if (props.activeTool === 'import') {
    return (
      <>
        {overlay}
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
      </>
    );
  }
  if (props.activeTool === 'layers') {
    return (
      <>
        {overlay}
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
      </>
    );
  }
  return (
    <>
      {overlay}
      <Suspense fallback={null}>{renderScanToolBody(props)}</Suspense>
    </>
  );
}
