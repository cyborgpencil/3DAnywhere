import type { FeatureHostContext, ScanNode } from '@3da/core';
import type { ScanChromeRenderProps, ScanSessionUiState } from './scanSessionBridge';
import type { ScanSliceResult } from './scanTypes';
import type { useScanAlignMeasureActions } from './useScanAlignMeasureActions';
import type { useScanPhase3FitActions } from './useScanPhase3FitActions';

type AlignMeasureApi = ReturnType<typeof useScanAlignMeasureActions>;
type Phase3FitApi = ReturnType<typeof useScanPhase3FitActions>;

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

function makeAlignProps(
  scan: ScanNode,
  am: AlignMeasureApi,
  selectionSets: ReturnType<FeatureHostContext['document']['getDocument']>['scanRe'] extends infer R
    ? R extends { readonly selections?: infer S }
      ? NonNullable<S>
      : readonly []
    : readonly [],
  onClose: () => void,
) {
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
    symmetryProps: {
      seedMode: am.sym.symSeedMode,
      selectionSets,
      regionSetId: am.sym.symRegionSetId,
      toleranceMm: am.sym.symTolMm,
      offsetDeltaMm: am.sym.symOffsetDeltaMm,
      tiltXDeg: am.sym.symTiltXDeg,
      tiltYDeg: am.sym.symTiltYDeg,
      showMirror: am.sym.symShowMirror,
      pickActive: am.sym.symPickActive,
      pickCount: am.sym.symPickPts.length,
      result: am.sym.symResult,
      error: am.sym.symError,
      onChangeSeedMode: am.sym.setSymSeedMode,
      onChangeRegionSet: am.sym.setSymRegionSetId,
      onChangeTolerance: am.sym.setSymTolMm,
      onChangeAdjustment: am.sym.applySymAdjustment,
      onToggleMirror: am.sym.toggleMirroredOverlay,
      onTogglePick: am.sym.toggleSymPick,
      onSeed: () => {
        am.sym.runSeedSymmetry();
      },
      onOptimize: am.sym.runOptimizeSymmetry,
      onCreateDatumPlane: am.sym.createSymmetryDatumPlane,
      onClose,
    },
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

function makeRegisterPanelProps(
  s: ScanSessionUiState,
  p3: Phase3FitApi,
  regSets: ReturnType<FeatureHostContext['document']['getDocument']>['scanRe'] extends infer R
    ? R extends { readonly selections?: infer S }
      ? NonNullable<S>
      : readonly []
    : readonly [],
  onClose: () => void,
) {
  return {
    scans: s.scans,
    movingScanId: p3.reg.movingScanId,
    fixedScanId: p3.reg.fixedScanId,
    pickMode: p3.reg.pickMode,
    pairs: p3.reg.pairs,
    selectionSets: regSets,
    regionSetId: p3.reg.regionSetId,
    maxDistanceMm: p3.reg.maxDistanceMm,
    kabschResult: p3.reg.kabschResult,
    icpResult: p3.reg.icpResult,
    error: p3.reg.regError,
    onChangeMovingScan: p3.reg.setMovingScanId,
    onChangeFixedScan: p3.reg.setFixedScanId,
    onChangePickMode: p3.reg.setPickMode,
    onAutoSeedPairs: p3.reg.autoSeedPairs,
    onClearPairs: p3.reg.clearPairs,
    onChangeRegionSet: p3.reg.setRegionSetId,
    onChangeMaxDistance: p3.reg.setMaxDistanceMm,
    onRunKabsch: p3.reg.runKabsch,
    onRunIcp: p3.reg.runIcp,
    onApply: p3.reg.applyRegistration,
    tab: p3.reg.regTab,
    onChangeTab: p3.reg.setRegTab,
    globalProps: {
      scans: s.scans,
      includedScanIds: p3.reg.globalIncludedIds,
      fixedScanId: p3.reg.globalFixedScanId,
      maxDistanceMm: p3.reg.globalMaxDistMm,
      minOverlapPct: p3.reg.globalMinOverlapPct,
      result: p3.reg.globalResult,
      error: p3.reg.globalError,
      onToggleIncludeScan: p3.reg.toggleIncludeScan,
      onChangeFixedScan: p3.reg.setGlobalFixedScanId,
      onChangeMaxDistance: p3.reg.setGlobalMaxDistMm,
      onChangeMinOverlap: p3.reg.setGlobalMinOverlapPct,
      onRunGlobal: p3.reg.runGlobalAlign,
      onApplyGlobal: p3.reg.applyGlobalAlign,
      onClose,
    },
    onClose,
  };
}

function makePhase3Props(
  scan: ScanNode,
  host: FeatureHostContext,
  s: ScanSessionUiState,
  p3: Phase3FitApi,
  sliceResult: ScanSliceResult | null,
  onClose: () => void,
) {
  const allSets = host.document.getDocument().scanRe?.selections ?? [];
  const movingId = p3.reg.movingScanId;
  const regSets = movingId ? allSets.filter((x) => x.scanId === movingId) : [];
  const primSets = allSets.filter((x) => x.scanId === scan.id);
  return {
    registerPanelProps: makeRegisterPanelProps(s, p3, regSets, onClose),
    primitivesPanelProps: {
      scan,
      kind: p3.prim.primKind,
      toleranceMm: p3.prim.primTolMm,
      selectionSets: primSets,
      regionSetId: p3.prim.primRegionSetId,
      result: p3.prim.primResult,
      error: p3.prim.primError,
      onChangeKind: p3.prim.setPrimKind,
      onChangeTolerance: p3.prim.setPrimTolMm,
      onChangeRegionSet: p3.prim.setPrimRegionSetId,
      onFit: p3.prim.runFitPrimitive,
      onCreateReference: p3.prim.createPrimitiveReference,
      tab: p3.prim.primTab,
      onChangeTab: p3.prim.setPrimTab,
      constraintsProps: {
        fittedList: p3.prim.fittedList,
        anchorId: p3.prim.conAnchorId,
        targetId: p3.prim.conTargetId,
        constraintKind: p3.prim.conKind,
        distanceMm: p3.prim.conDistMm,
        lastResult: p3.prim.conResult,
        error: p3.prim.conError,
        onChangeAnchor: p3.prim.setConAnchorId,
        onChangeTarget: p3.prim.setConTargetId,
        onChangeKind: p3.prim.setConKind,
        onChangeDistance: p3.prim.setConDistMm,
        onApply: p3.prim.applyConstraint,
        onResetTarget: p3.prim.resetTargetConstraint,
      },
      onClose,
    },
    sketchFitPanelProps: {
      scan,
      sliceLoopCount: sliceResult?.loops2D.length ?? 0,
      sliceOpenCount: sliceResult?.openChains2D?.length ?? 0,
      fitToleranceMm: p3.fit.fitTolMm,
      offsetEnabled: p3.fit.offsetEnabled,
      offsetMm: p3.fit.offsetMm,
      wallThicknessMm: p3.fit.wallThicknessMm,
      fitResult: p3.fit.fitResult,
      offsetResult: p3.fit.offsetResult,
      onChangeFitTolerance: p3.fit.setFitTolMm,
      onToggleOffset: p3.fit.setOffsetEnabled,
      onChangeOffsetMm: p3.fit.setOffsetMm,
      onChangeWallMm: p3.fit.setWallThicknessMm,
      onSendFittedSketch: p3.fit.sendFittedSketch,
      onClose,
    },
  };
}

/** Attaches Align, Measure, Register, Primitives, Fit Sketch, Slice, and overlay props. */
export function buildEnrichedScanChromeProps(params: {
  readonly base: ScanChromeRenderProps | null;
  readonly host: FeatureHostContext;
  readonly s: ScanSessionUiState;
  readonly am: AlignMeasureApi;
  readonly phase3?: Phase3FitApi | undefined;
  readonly sliceResult: ScanSliceResult | null;
  readonly busy: boolean;
  readonly onPickViewportRay: ScanChromeRenderProps['onPickViewportRay'];
}): ScanChromeRenderProps | null {
  const { base, host, s, am, phase3, sliceResult, busy, onPickViewportRay } = params;
  const scan = s.activeScan;
  if (!base || !scan) return base;
  const scanSelSets =
    host.document.getDocument().scanRe?.selections?.filter((x) => x.scanId === scan.id) ?? [];
  const range = buildSliceRange(scan, s.sliceOpts.plane);
  const onClose = () => {
    s.setActiveTool(null);
  };
  const p3Props = phase3 ? makePhase3Props(scan, host, s, phase3, sliceResult, onClose) : {};
  const mergedOverlay = phase3
    ? {
        ...am.overlayState,
        pickingActive:
          am.overlayState.pickingActive ||
          (s.activeTool === 'register' && phase3.reg.pickMode !== 'off'),
        registerPairs: s.activeTool === 'register' ? phase3.reg.pairs : [],
        primitivePreview: s.activeTool === 'primitives' ? phase3.prim.primResult : null,
        offsetLoops3D: s.activeTool === 'sketch-fit' ? phase3.fit.offsetPreview3D : [],
        sliceLoops3D:
          (s.activeTool === 'slice' && am.multiSec.sectionMode === 'single') ||
          s.activeTool === 'sketch-fit'
            ? (sliceResult?.loops3D ?? [])
            : [],
      }
    : am.overlayState;
  return {
    ...base,
    ...p3Props,
    alignPanelProps: makeAlignProps(scan, am, scanSelSets, onClose),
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
      multiSectionProps: {
        mode: am.multiSec.sectionMode,
        startOffsetMm: am.multiSec.rangeStartMm,
        endOffsetMm: am.multiSec.rangeEndMm,
        count: am.multiSec.sectionCount,
        radialAxis: am.multiSec.radialAxis,
        radialSweepDeg: am.multiSec.radialSweepDeg,
        result: am.multiSec.multiResult,
        onChangeMode: am.multiSec.setSectionMode,
        onChangeStartOffset: am.multiSec.setRangeStartMm,
        onChangeEndOffset: am.multiSec.setRangeEndMm,
        onChangeCount: am.multiSec.setSectionCount,
        onChangeRadialAxis: am.multiSec.setRadialAxis,
        onChangeRadialSweep: am.multiSec.setRadialSweepDeg,
      },
      onSendMultiSection: am.multiSec.sendMultiSectionSketches,
    },
    overlayState: mergedOverlay,
    onPickViewportRay,
    onDragSliceOffset: (nextOffsetMm) => {
      s.setSliceOpts((cur) => ({ ...cur, offsetMm: nextOffsetMm }));
    },
  };
}
