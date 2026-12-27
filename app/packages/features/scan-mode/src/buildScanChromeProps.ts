import type { FeatureHostContext, ScanNode } from '@3da/core';
import type { ScanChromeRenderProps, ScanSessionUiState } from './scanSessionBridge';
import type { ScanSliceResult } from './scanTypes';
import type { useScanAlignMeasureActions } from './useScanAlignMeasureActions';

type AlignMeasureApi = ReturnType<typeof useScanAlignMeasureActions>;

function buildSliceRange(scan: ScanNode, plane: string) {
  const b = scan.boundsMm;
  const span = Math.max(20, b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ);
  const midOff =
    plane === 'XY'
      ? (b.minZ + b.maxZ) * 0.5
      : plane === 'XZ'
        ? (b.minY + b.maxY) * 0.5
        : (b.minX + b.maxX) * 0.5;
  return {
    minOffsetMm: Number((midOff - span * 0.75).toFixed(1)),
    maxOffsetMm: Number((midOff + span * 0.75).toFixed(1)),
  };
}

function makeAlignProps(scan: ScanNode, am: AlignMeasureApi, onClose: () => void) {
  return {
    scan,
    tab: am.alignTab,
    manualTransform: am.manualTransform,
    primaryPts: am.primaryPts,
    primaryAxis: am.primaryAxis,
    primaryFlip: am.primaryFlip,
    primaryOffsetMm: am.primaryOffsetMm,
    secondaryPts: am.secondaryPts,
    secondaryAxis: am.secondaryAxis,
    secondaryFlip: am.secondaryFlip,
    secondaryOffsetMm: am.secondaryOffsetMm,
    tertiaryPt: am.tertiaryPt,
    pickTarget: am.datumPickTarget,
    datumPreview: am.datumPreview,
    datumError: am.datumError,
    onChangeTab: am.setAlignTab,
    onChangeManualTransform: am.setManualTransform,
    onApplyManualTransform: am.applyManualTransform,
    onPcaAutoOrient: am.applyPcaAutoOrient,
    onAlignToView: am.applyAlignToView,
    onResetTransform: am.resetTransform,
    onChangePickTarget: am.setDatumPickTarget,
    onChangePrimaryAxis: am.setPrimaryAxis,
    onTogglePrimaryFlip: am.togglePrimaryFlip,
    onChangePrimaryOffset: am.setPrimaryOffsetMm,
    onFitPrimaryFromScan: am.fitPrimaryFromScan,
    onClearPrimary: am.clearPrimary,
    onChangeSecondaryAxis: am.setSecondaryAxis,
    onToggleSecondaryFlip: am.toggleSecondaryFlip,
    onChangeSecondaryOffset: am.setSecondaryOffsetMm,
    onClearSecondary: am.clearSecondary,
    onUseCentroidOrigin: am.useCentroidOrigin,
    onClearTertiary: am.clearTertiary,
    onCreateDatumPlane: am.createDatumPlane,
    onApplyDatum321: am.applyDatum321,
    onClose,
  };
}

function makeMeasureProps(
  scan: ScanNode,
  scans: readonly ScanNode[],
  am: AlignMeasureApi,
  busy: boolean,
  onClose: () => void,
) {
  return {
    scan,
    scans,
    tool: am.measureTool,
    picks: am.measurePicks,
    gapTargetScanId: am.gapTargetScanId,
    distanceResult: am.distanceResult,
    angleResult: am.angleResult,
    circleResult: am.circleResult,
    gapResult: am.gapResult,
    measureError: am.measureError,
    pinned: am.pinnedMeasures,
    caliperMeasuredMm: am.caliperMeasuredMm,
    caliperKnownMm: am.caliperKnownMm,
    caliperFactor: am.caliperFactor,
    caliperDeltaPct: am.caliperDeltaPct,
    busy,
    onChangeTool: am.setMeasureTool,
    onChangeGapTarget: am.setGapTargetScanId,
    onComputeGap: am.computeGap,
    onClearPicks: am.clearMeasurePicks,
    onPinCurrent: am.pinCurrentMeasurement,
    onRemovePin: am.removePin,
    onUsePinForCaliper: am.setCaliperMeasuredMm,
    onChangeCaliperMeasured: am.setCaliperMeasuredMm,
    onChangeCaliperKnown: am.setCaliperKnownMm,
    onApplyCaliper: () => {
      void am.applyCaliperCalibration();
    },
    onClose,
  };
}

/** Attaches Align, Measure, enhanced Slice, and overlay props onto ScanChromeRenderProps. */
export function buildEnrichedScanChromeProps(params: {
  readonly base: ScanChromeRenderProps | null;
  readonly host: FeatureHostContext;
  readonly s: ScanSessionUiState;
  readonly am: AlignMeasureApi;
  readonly sliceResult: ScanSliceResult | null;
  readonly busy: boolean;
  readonly onPickViewportRay: ScanChromeRenderProps['onPickViewportRay'];
}): ScanChromeRenderProps | null {
  const { base, host, s, am, sliceResult, busy, onPickViewportRay } = params;
  const scan = s.activeScan;
  if (!base || !scan) return base;
  const scanSelSets =
    host.document.getDocument().scanRe?.selections?.filter((x) => x.scanId === scan.id) ?? [];
  const range = buildSliceRange(scan, s.sliceOpts.plane);
  const onClose = () => {
    s.setActiveTool(null);
  };
  return {
    ...base,
    alignPanelProps: makeAlignProps(scan, am, onClose),
    measurePanelProps: makeMeasureProps(scan, s.scans, am, busy, onClose),
    sliceExtraProps: {
      openChainCount: sliceResult?.openChains2D?.length ?? 0,
      ...range,
      datumPlanes: am.datumPlanes,
      selectionSets: scanSelSets,
      pickingNormal: am.pickingSliceNormal,
      linkedSketchName: am.linkedSketchName,
      onTogglePickNormal: am.togglePickSliceNormal,
      onUpdateLinkedSketch: am.updateLinkedSliceSketch,
    },
    overlayState: am.overlayState,
    onPickViewportRay,
    onDragSliceOffset: (nextOffsetMm) => {
      s.setSliceOpts((cur) => ({ ...cur, offsetMm: nextOffsetMm }));
    },
  };
}
