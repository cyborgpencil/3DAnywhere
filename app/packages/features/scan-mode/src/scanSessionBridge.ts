import type { NodeId, ScanCropBoxMm, ScanNode, ScanUnit, WorldScanMesh } from '@3da/core';
import type * as ScanModeApi from './index';
import type { ScanCleanupChromeProps, ScanCleanupOverlayMarker } from './scanCleanupTypes';
import type { ScanToolId } from './scanModeTools';
import type {
  ScanMeshData,
  ScanPointCloudData,
  ScanReconstructOptions,
  ScanSliceOptions,
  ScanSliceResult,
  ScanWorkerJobInput,
  ScanWorkerJobOutput,
} from './scanTypes';
import type { ScanAlignPanelProps } from './ui/ScanAlignPanel';
import type { ScanImportFileEntry } from './ui/ScanImportPanel';
import type { ScanMeasurePanelProps } from './ui/ScanMeasurePanel';
import type { ScanPrimitivesPanelProps } from './ui/ScanPrimitivesPanel';
import type { ScanRegisterPanelProps } from './ui/ScanRegisterPanel';
import type { ScanSketchFitPanelProps } from './ui/ScanSketchFitPanel';
import type { ScanSlicePanelProps } from './ui/ScanSlicePanel';
import type { ScanViewportOverlayState } from './useScanAlignMeasureActions';
import type {
  ScanAnalysisChromeProps,
  ScanAnalysisOverlayState,
  ScanAnalysisSourceItem,
} from './scanAnalysisTypes';
import type { ScanMeshOpsChromeProps, ScanMeshOpsOverlayState } from './scanMeshOpsTypes';
import type {
  ScanExportOptions,
  ScanPartCheckSource,
  ScanValidateChromeProps,
  ScanValidationIssue,
  ScanValidationOverlayState,
} from './scanValidationTypes';
import type { ScanSketch3dChromeProps, ScanSurfaceChromeProps } from './scanSurfaceTypes';
import type { ScanSurfaceOverlayPayload } from './useScanSurfaceActions';
import type {
  HybridBooleanExecutionRequest,
  HybridBooleanExecutionResult,
  ScanHybridBooleanChromeProps,
  ScanSolidsChromeProps,
  ScanSolidsOverlayPayload,
} from './scanSolidTypes';

export type ScanModeFeatureApi = Pick<
  typeof ScanModeApi,
  | 'applySelectionOp'
  | 'buildPointCloudData'
  | 'buildSampleScanPly'
  | 'buildScanModeRailActions'
  | 'buildSliceSketchCommands'
  | 'buildTriangleAdjacency'
  | 'computeSectionSlice'
  | 'detectFloatingFragments'
  | 'findConnectedComponents'
  | 'growSelection'
  | 'invertSelection'
  | 'selectTapToGrow'
  | 'shrinkSelection'
> &
  Partial<
    Pick<
      typeof ScanModeApi,
      | 'buildFittedSketchCommands'
      | 'buildHistoryParamEditCommand'
      | 'buildPrimitiveCircleCommands'
      | 'buildPrimitiveCylinderCommands'
      | 'buildPrimitivePlaneCommands'
      | 'buildRegistrationRecordCommand'
      | 'buildSnapped3DSketchCommands'
      | 'collectLinkedReHistory'
      | 'computeClearanceAndInterference'
      | 'computeClearanceOffset'
      | 'computeDeviationHeatmap'
      | 'computeMultiScanSectionSlice'
      | 'computeWallThicknessHeatmap'
      | 'computeMeshVertexNormals'
      | 'fitPrimitiveCircle'
      | 'fitPrimitiveCylinder'
      | 'fitPrimitivePlane'
      | 'fitSectionContoursToPrimitives'
      | 'mergeSegmentRegions'
      | 'pickScanSurfacePoint'
      | 'probeDeviationAtPoint'
      | 'refineRegistrationIcp'
      | 'runSafeHistoryRebuild'
      | 'snapStrokeToScanMesh'
      | 'solveKabschRigidTransform'
      | 'splitSegmentRegion'
      | 'suggestBoundaryCornerAnchors'
      | 'transformPointByScan'
      | 'transformPositionsByScan'
      | 'validateFinishedPartBodies'
      | 'adjustSymmetryPlane'
      | 'buildSymmetryDatumPlaneCommands'
      | 'evaluateSymmetryPlane'
      | 'optimizeSymmetryPlane'
      | 'seedSymmetryPlane'
      | 'buildGlobalAlignCommands'
      | 'runGlobalMultiScanAlignment'
      | 'buildMultiSectionSketchCommands'
      | 'computeParallelSections'
      | 'computeRadialSections'
      | 'computeSilhouetteOutline'
      | 'computeStackedSections'
      | 'buildPrimitiveConeCommands'
      | 'buildPrimitiveSphereCommands'
      | 'buildPrimitiveTorusCommands'
      | 'fitPrimitiveCone'
      | 'fitPrimitiveSphere'
      | 'fitPrimitiveTorus'
      | 'applyPrimitiveConstraint'
      | 'buildConstrainedPrimitiveUpdateCommands'
      | 'evaluatePrimitiveRms'
      | 'applyVariableOffsetRelief'
      | 'buildScanPipeMesh'
      | 'buildScan3DSweepMesh'
      | 'buildScanSweepCommands'
      | 'buildMeshShell'
      | 'buildScanShellCommands'
      | 'buildScanSplitCommands'
      | 'splitMeshByPlaneWithCap'
      | 'buildScanMirrorCommands'
      | 'buildScanLinearPatternCommands'
      | 'buildScanCircularPatternCommands'
      | 'mirrorMeshAcrossPlane'
      | 'buildLinearPatternMeshes'
      | 'buildCircularPatternMeshes'
      | 'computeZebraQualityMetrics'
      | 'computeCurvatureHeatmap'
      | 'computeDraftAnalysis'
      | 'computeUndercutAnalysis'
      | 'computePrintOverhangAnalysis'
    >
  >;

export type ScanChromeRenderProps = {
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
  readonly alignPanelProps?: ScanAlignPanelProps | undefined;
  readonly registerPanelProps?: ScanRegisterPanelProps | undefined;
  readonly primitivesPanelProps?: ScanPrimitivesPanelProps | undefined;
  readonly sketchFitPanelProps?: ScanSketchFitPanelProps | undefined;
  readonly measurePanelProps?: ScanMeasurePanelProps | undefined;
  readonly sketch3dPanelProps?: ScanSketch3dChromeProps | undefined;
  readonly surfacePanelProps?: ScanSurfaceChromeProps | undefined;
  readonly solidsPanelProps?: ScanSolidsChromeProps | undefined;
  readonly hybridBooleanPanelProps?: ScanHybridBooleanChromeProps | undefined;
  readonly analysisPanelProps?: ScanAnalysisChromeProps | undefined;
  readonly analysisOverlayState?: ScanAnalysisOverlayState | undefined;
  readonly onDragAnalysisCutOffset?: ((nextOffsetMm: number) => void) | undefined;
  readonly validatePanelProps?: ScanValidateChromeProps | undefined;
  readonly validationOverlayState?: ScanValidationOverlayState | undefined;
  readonly onZoomToValidationIssue?: ((issue: ScanValidationIssue) => void) | undefined;
  readonly meshOpsPanelProps?: ScanMeshOpsChromeProps | undefined;
  readonly meshOpsOverlayState?: ScanMeshOpsOverlayState | undefined;
  readonly onRemoveMeshOpsAnchor?: ((vertexIndex: number) => void) | undefined;
  readonly sliceExtraProps?: Partial<ScanSlicePanelProps> | undefined;
  readonly overlayState?: ScanViewportOverlayState | undefined;
  readonly onPickViewportRay?:
    | ((
        origin: { x: number; y: number; z: number },
        dir: { x: number; y: number; z: number },
      ) => void)
    | undefined;
  readonly onDragSliceOffset?: ((nextOffsetMm: number) => void) | undefined;
};

export type ScanWorkerRunnerSlice = {
  readonly busy: boolean;
  readonly progressPct: number;
  readonly error: string | null;
  readonly cancelJob: () => void;
  readonly runWorkerJob: (
    key: string,
    input: ScanWorkerJobInput,
  ) => Promise<ScanWorkerJobOutput | null>;
};

export type ScanPreviewOverlaySpec = {
  readonly scanId: NodeId;
  readonly cropBox?: ScanCropBoxMm | undefined;
  readonly selectedTriangleIndices?: readonly number[] | null | undefined;
  readonly hiddenTriangleIndices?: readonly number[] | null | undefined;
  readonly markers?: readonly ScanCleanupOverlayMarker[] | null | undefined;
  readonly sectionSlice?:
    | {
        readonly plane: ScanSliceResult['plane'];
        readonly offsetMm: number;
        readonly boundsMm: ScanCropBoxMm;
        readonly loops: ScanSliceResult['loops3D'];
      }
    | undefined;
  readonly heatmapMesh?: WorldScanMesh | null | undefined;
};

export type ScanSessionBridge = {
  readonly getScanRecord: (scan: ScanNode) => { readonly cloud: ScanPointCloudData } | undefined;
  readonly listAnalysisSources?: (() => readonly ScanAnalysisSourceItem[]) | undefined;
  readonly listFinishedPartCheckSources?: (() => readonly ScanPartCheckSource[]) | undefined;
  readonly zoomCameraToIssuePoint?:
    ((ptMm: { x: number; y: number; z: number }) => void) | undefined;
  readonly rebuildFinishedPart?: (() => Promise<boolean>) | undefined;
  readonly exportFinishedPartFromScan?:
    | ((
        opts: ScanExportOptions,
        mode: 'download' | 'share',
      ) => Promise<'exported' | 'shared' | 'blocked-mesh-only' | 'empty' | 'unavailable'>)
    | undefined;
  readonly setPreviewOverlay: (overlay: ScanPreviewOverlaySpec | null) => void;
  readonly setSurfaceOverlay?: ((overlay: ScanSurfaceOverlayPayload | null) => void) | undefined;
  readonly setSolidsOverlay?: ((overlay: ScanSolidsOverlayPayload | null) => void) | undefined;
  readonly resolvePlaneFrame?:
    | ((planeId: NodeId) => {
        readonly origin: { x: number; y: number; z: number };
        readonly xAxis: { x: number; y: number; z: number };
        readonly yAxis: { x: number; y: number; z: number };
        readonly normal: { x: number; y: number; z: number };
      })
    | undefined;
  readonly executeHybridBoolean?:
    | ((
        req: HybridBooleanExecutionRequest,
        onProgress?: (pct: number) => void,
      ) => Promise<HybridBooleanExecutionResult>)
    | undefined;
  readonly cancelHybridBoolean?: (() => void) | undefined;
  readonly openPartsTool?:
    | ((
        tool:
          | 'extrude'
          | 'revolve'
          | 'hole'
          | 'bridge'
          | 'loft'
          | 'fillet'
          | 'boolean'
          | 'sweep'
          | 'shell'
          | 'split'
          | 'mirror-body'
          | 'circular-pattern'
          | 'pattern',
      ) => void)
    | undefined;
  readonly commitSurfaceMeshBody?:
    | ((name: string, mesh: ScanMeshData, existingBodyId?: NodeId | null) => Promise<NodeId>)
    | undefined;
  readonly commitDerivedScan?: ((name: string, cloud: ScanPointCloudData) => NodeId) | undefined;
  readonly commitImportedScan: (
    mod: ScanModeFeatureApi,
    fileName: string,
    res: Extract<ScanWorkerJobOutput, { readonly op: 'parse' }>,
    rawOriginalBytes?: Uint8Array,
  ) => { readonly scanId: NodeId; readonly cloud: ScanPointCloudData };
  readonly applyCloudUpdate: (
    mod: ScanModeFeatureApi,
    scan: ScanNode,
    cloud: ScanPointCloudData,
    patch: Partial<ScanNode>,
    label: string,
    toast: string,
  ) => void;
  readonly exportScanAsMeshFile: (
    cloud: ScanPointCloudData,
    scanName: string,
    fmt: 'stl',
  ) => Promise<{
    readonly fileName: string;
    readonly triangleCount: number;
    readonly mesh: ScanMeshData;
  }>;
  readonly exitToSketch: (sketchId: NodeId) => void;
};

export type ScanSessionUiState = {
  readonly active: boolean;
  readonly setActive: (v: boolean) => void;
  readonly feature: ScanModeFeatureApi | null;
  readonly setFeature: (m: ScanModeFeatureApi) => void;
  readonly ensureLoaded: () => Promise<ScanModeFeatureApi>;
  readonly activeTool: ScanToolId | null;
  readonly setActiveTool: (
    v: ScanToolId | null | ((cur: ScanToolId | null) => ScanToolId | null),
  ) => void;
  readonly setSelectedScanId: (id: NodeId | null) => void;
  readonly cropBox: ScanCropBoxMm | null;
  readonly setCropBox: (b: ScanCropBoxMm | null) => void;
  readonly sigma: number;
  readonly setSigma: (s: number) => void;
  readonly decimateTarget: number;
  readonly setDecimateTarget: (v: number) => void;
  readonly remeshEdgeMm: number;
  readonly setRemeshEdgeMm: (v: number) => void;
  readonly reconOpts: ScanReconstructOptions;
  readonly setReconOpts: (opts: ScanReconstructOptions) => void;
  readonly sliceOpts: ScanSliceOptions;
  readonly setSliceOpts: (
    v: ScanSliceOptions | ((cur: ScanSliceOptions) => ScanSliceOptions),
  ) => void;
  readonly scans: readonly ScanNode[];
  readonly referenceVisibleInPart: boolean;
  readonly activeScan: ScanNode | null;
};

type ScanChromeActions = {
  readonly importScanBytes: (
    name: string,
    bytes: Uint8Array,
    units: ScanUnit,
    scaleFactor?: number,
  ) => Promise<void>;
  readonly importScanFiles: (
    files: readonly ScanImportFileEntry[],
    units: ScanUnit,
    scaleFactor: number,
  ) => Promise<void>;
  readonly confirmUnitsAndScale: (units: ScanUnit, scaleFactor: number) => Promise<void>;
  readonly importSample: (units: ScanUnit) => Promise<void>;
  readonly toggleScanVisible: (scanId: NodeId) => void;
  readonly toggleScanLock: (scanId: NodeId) => void;
  readonly changeScanColor: (scanId: NodeId, colorHex: string) => void;
  readonly changeScanOpacity: (scanId: NodeId, opacity: number) => void;
  readonly isolateScan: (scanId: NodeId) => void;
  readonly showAllScans: () => void;
  readonly toggleReferenceVisibleInPart: (visible: boolean) => void;
  readonly applyCrop: () => Promise<void>;
  readonly applyClean: () => Promise<void>;
  readonly applyDecimateOrRemesh: () => Promise<void>;
  readonly applyReconstruct: () => Promise<void>;
};

export function buildLazyScanChromeProps(
  s: ScanSessionUiState,
  runner: ScanWorkerRunnerSlice,
  actions: ScanChromeActions,
  sliceLoopCount: number,
  sendSliceToSketch: () => void,
  cleanup: ScanCleanupChromeProps,
): ScanChromeRenderProps {
  return {
    activeTool: s.activeTool,
    activeScan: s.activeScan,
    scans: s.scans,
    referenceVisibleInPart: s.referenceVisibleInPart,
    cropBox: s.cropBox ?? s.activeScan?.boundsMm ?? null,
    sigma: s.sigma,
    decimateTarget: s.decimateTarget,
    remeshEdgeMm: s.remeshEdgeMm,
    reconOpts: s.reconOpts,
    sliceOpts: s.sliceOpts,
    sliceLoopCount,
    busy: runner.busy,
    progressPct: runner.progressPct,
    error: runner.error,
    onImportBytes: (name, bytes, units, scaleFactor) => {
      void actions.importScanBytes(name, bytes, units, scaleFactor);
    },
    onImportFiles: (files, units, scaleFactor) => {
      void actions.importScanFiles(files, units, scaleFactor);
    },
    onConfirmUnitsAndScale: (units, scaleFactor) => {
      void actions.confirmUnitsAndScale(units, scaleFactor);
    },
    onImportSample: (units) => {
      void actions.importSample(units);
    },
    onSelectScan: s.setSelectedScanId,
    onToggleScanVisible: actions.toggleScanVisible,
    onToggleScanLock: actions.toggleScanLock,
    onChangeScanColor: actions.changeScanColor,
    onChangeScanOpacity: actions.changeScanOpacity,
    onIsolateScan: actions.isolateScan,
    onShowAllScans: actions.showAllScans,
    onToggleReferenceVisibleInPart: actions.toggleReferenceVisibleInPart,
    onSwitchTool: s.setActiveTool,
    onChangeCropBox: s.setCropBox,
    onChangeSigma: s.setSigma,
    onResetCropBox: () => {
      if (s.activeScan) s.setCropBox(s.activeScan.boundsMm);
    },
    onApplyCrop: () => {
      void actions.applyCrop();
    },
    onApplyClean: () => {
      void actions.applyClean();
    },
    onChangeDecimateTarget: s.setDecimateTarget,
    onChangeRemeshEdgeMm: s.setRemeshEdgeMm,
    onApplyDecimateOrRemesh: () => {
      void actions.applyDecimateOrRemesh();
    },
    onChangeReconOpts: s.setReconOpts,
    onApplyReconstruct: () => {
      void actions.applyReconstruct();
    },
    onChangeSliceOpts: s.setSliceOpts,
    onSendSliceToSketch: sendSliceToSketch,
    onCancelJob: runner.cancelJob,
    onClose: () => {
      s.setActiveTool(null);
    },
    cleanup,
  };
}
