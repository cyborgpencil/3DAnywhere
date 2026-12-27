import type { NodeId, ScanTransform, Vec3, Vec3Mm } from '@3da/core';
import type { AutoSurfaceDensity, AutoSurfaceResult } from './scanAutoSurface';
import type { QuadSurfaceEvalResult, QuadSymmetryAxis } from './scanQuadFreeform';
import type { SurfaceContinuity, SurfaceExtendEdge } from './scanSurfaceOps';
import type { ScanMeshData } from './scanTypes';

export type Scan3DSnapMode = 'closest' | 'normal-ray' | 'off';

export type Scan3DSketchPoint = {
  readonly id: string;
  readonly point: Vec3Mm;
  readonly normal?: Vec3 | undefined;
  readonly distanceMm: number;
  readonly snapped: boolean;
  readonly pass: boolean;
};

export type Scan3DSketchSnapOptions = {
  readonly mode: Scan3DSnapMode;
  readonly resampleSpacingMm: number;
  readonly simplifyTolMm: number;
  readonly closed: boolean;
  readonly toleranceMm: number;
};

export type Scan3DSketchFitResult = {
  readonly points: readonly Scan3DSketchPoint[];
  readonly resampledCurve: readonly Vec3Mm[];
  readonly maxDistMm: number;
  readonly rmsDistMm: number;
  readonly withinTolPct: number;
  readonly closed: boolean;
  readonly mode: Scan3DSnapMode;
};

export type ScanSurfaceControlGrid = {
  readonly gridU: number;
  readonly gridV: number;
  readonly originMm: Vec3Mm;
  readonly uAxis: Vec3;
  readonly vAxis: Vec3;
  readonly wAxis: Vec3;
  readonly uMin: number;
  readonly uMax: number;
  readonly vMin: number;
  readonly vMax: number;
  readonly controlW: readonly number[];
};

export type ScanSurfaceFitInput = {
  readonly mesh: ScanMeshData;
  readonly transform?: ScanTransform | undefined;
  readonly triangleIndices?: readonly number[] | undefined;
  readonly boundaryLoop3D?: readonly Vec3[] | undefined;
  readonly smoothness: number;
  readonly autoFit?: boolean | undefined;
  readonly targetTolMm?: number | undefined;
  readonly extensionPct?: number | undefined;
  readonly tessU?: number | undefined;
  readonly tessV?: number | undefined;
};

export type ScanFittedSurfaceResult = {
  readonly mesh: ScanMeshData;
  readonly uvs: Float32Array;
  readonly grid: ScanSurfaceControlGrid;
  readonly rmsMm: number;
  readonly p95Mm: number;
  readonly maxMm: number;
  readonly withinTolPct: number;
  readonly triangleCount: number;
};

export type ScanSurfaceTrimMode = 'sketch-loop' | 'plane';
export type ScanSurfaceKeepSide = 'inside' | 'outside';

export type ScanSurfaceTrimOptions = {
  readonly keepSide: ScanSurfaceKeepSide;
  readonly smoothBoundaryIters?: number | undefined;
  readonly anchorCornerIndices?: readonly number[] | undefined;
};

export type ScanSurfaceTrimResult = {
  readonly mesh: ScanMeshData;
  readonly uvs: Float32Array;
  readonly boundaryLoops3D: readonly (readonly Vec3Mm[])[];
  readonly selfIntersecting: boolean;
  readonly warning: string | null;
  readonly triangleCount: number;
};

export type ScanThickenDirection = 'outside' | 'inside' | 'both';

export type ScanThickenOptions = {
  readonly offsetMm: number;
  readonly thicknessMm: number;
  readonly direction: ScanThickenDirection;
  readonly smoothOffsetIters?: number | undefined;
};

export type ScanThickenResult = {
  readonly mesh: ScanMeshData;
  readonly watertight: boolean;
  readonly boundaryEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly invertedTriangleIndices: readonly number[];
  readonly volumeMm3: number;
  readonly minThicknessMm: number;
  readonly warning: string | null;
};

export type ScanSurfaceOverlayPin = {
  readonly id: string;
  readonly positionMm: Vec3Mm;
  readonly label: string;
  readonly kind: 'sketch3d-pt' | 'trim-anchor' | 'self-intersection' | 'quad-vtx';
  readonly pass?: boolean | undefined;
};

export type ScanSurfaceTab = 'fit' | 'trim' | 'thicken' | 'quad' | 'auto' | 'ops';
export type ScanSurfaceOpsMode = 'fill' | 'extend' | 'blend';

export type ScanSurfaceP1ChromeProps = {
  readonly quadSnapMode: Scan3DSnapMode;
  readonly quadSymmetry: QuadSymmetryAxis;
  readonly quadSubdiv: 1 | 2 | 3;
  readonly quadExtrudeMm: number;
  readonly quadCageSummary: {
    readonly vertexCount: number;
    readonly faceCount: number;
    readonly creaseCount: number;
  } | null;
  readonly quadEval: QuadSurfaceEvalResult | null;
  readonly onChangeQuadSnapMode: (mode: Scan3DSnapMode) => void;
  readonly onChangeQuadSymmetry: (axis: QuadSymmetryAxis) => void;
  readonly onChangeQuadSubdiv: (level: 1 | 2 | 3) => void;
  readonly onChangeQuadExtrudeMm: (val: number) => void;
  readonly onSeedQuad: () => void;
  readonly onExtrudeQuadEdge: () => void;
  readonly onToggleQuadCrease: () => void;
  readonly onCommitQuadSurface: () => void;
  readonly autoDensity: AutoSurfaceDensity;
  readonly autoUseSelection: boolean;
  readonly autoTargetTolMm: number;
  readonly autoResult: AutoSurfaceResult | null;
  readonly onChangeAutoDensity: (density: AutoSurfaceDensity) => void;
  readonly onChangeAutoUseSelection: (use: boolean) => void;
  readonly onChangeAutoTargetTolMm: (val: number) => void;
  readonly onPreviewAutoSurface: () => void;
  readonly onAcceptAutoSurface: () => void;
  readonly onEditAutoInQuad: () => void;
  readonly opsMode: ScanSurfaceOpsMode;
  readonly opsContinuity: SurfaceContinuity;
  readonly opsFillSketchId: NodeId | null;
  readonly opsExtendEdge: SurfaceExtendEdge;
  readonly opsExtendMm: number;
  readonly opsBlendTargetId: string | null;
  readonly opsBlendBulge: number;
  readonly opsStatus: string | null;
  readonly onChangeOpsMode: (mode: ScanSurfaceOpsMode) => void;
  readonly onChangeOpsContinuity: (c: SurfaceContinuity) => void;
  readonly onChangeOpsFillSketchId: (id: NodeId | null) => void;
  readonly onChangeOpsExtendEdge: (edge: SurfaceExtendEdge) => void;
  readonly onChangeOpsExtendMm: (val: number) => void;
  readonly onChangeOpsBlendTargetId: (id: string | null) => void;
  readonly onChangeOpsBlendBulge: (val: number) => void;
  readonly onApplySurfaceOp: () => void;
};

export type ScanSurfaceRecord = {
  readonly id: string;
  readonly name: string;
  readonly bodyId: NodeId | null;
  readonly fitted: ScanFittedSurfaceResult;
  readonly sourceScanId: NodeId;
};

export type ScanSurfaceTrimPlaneAxis = 'XY' | 'XZ' | 'YZ';

export type ScanSurfaceChromeProps = {
  readonly tab: ScanSurfaceTab;
  readonly activeScanId: NodeId | null;
  readonly activeScanHasMesh: boolean;
  readonly selectionCount: number;
  readonly sketch3dChoices: readonly { readonly id: NodeId; readonly name: string }[];
  readonly surfaceChoices: readonly { readonly id: string; readonly name: string }[];
  readonly selectedSurfaceId: string | null;
  readonly sourceMode: 'selection' | 'sketch3d' | 'full';
  readonly sourceSketch3dId: NodeId | null;
  readonly smoothness: number;
  readonly autoFit: boolean;
  readonly targetTolMm: number;
  readonly extensionPct: number;
  readonly trimMode: ScanSurfaceTrimMode;
  readonly trimSketch3dId: NodeId | null;
  readonly trimPlaneAxis: ScanSurfaceTrimPlaneAxis;
  readonly trimPlaneOffsetMm: number;
  readonly keepSide: ScanSurfaceKeepSide;
  readonly smoothBoundaryIters: number;
  readonly offsetMm: number;
  readonly thicknessMm: number;
  readonly direction: ScanThickenDirection;
  readonly smoothOffsetIters: number;
  readonly lastFitMetrics: {
    readonly gridU: number;
    readonly gridV: number;
    readonly rmsMm: number;
    readonly p95Mm: number;
    readonly maxMm: number;
    readonly withinTolPct: number;
    readonly triangleCount: number;
  } | null;
  readonly lastTrimInfo: {
    readonly triangleCount: number;
    readonly selfIntersecting: boolean;
    readonly warning: string | null;
  } | null;
  readonly lastThickenInfo: {
    readonly watertight: boolean;
    readonly boundaryEdgeCount: number;
    readonly nonManifoldEdgeCount: number;
    readonly invertedCount: number;
    readonly volumeMm3: number;
    readonly minThicknessMm: number;
    readonly warning: string | null;
  } | null;
  readonly busy: boolean;
  readonly onChangeTab: (tab: ScanSurfaceTab) => void;
  readonly onSelectSurface: (id: string) => void;
  readonly onChangeSourceMode: (mode: 'selection' | 'sketch3d' | 'full') => void;
  readonly onChangeSourceSketch3d: (id: NodeId | null) => void;
  readonly onChangeSmoothness: (val: number) => void;
  readonly onChangeAutoFit: (val: boolean) => void;
  readonly onChangeTargetTol: (val: number) => void;
  readonly onChangeExtensionPct: (val: number) => void;
  readonly onPreviewFit: () => void;
  readonly onCreateSurface: () => void;
  readonly onChangeTrimMode: (mode: ScanSurfaceTrimMode) => void;
  readonly onChangeTrimSketch3d: (id: NodeId | null) => void;
  readonly onChangeTrimPlaneAxis: (axis: ScanSurfaceTrimPlaneAxis) => void;
  readonly onChangeTrimPlaneOffset: (val: number) => void;
  readonly onChangeKeepSide: (side: ScanSurfaceKeepSide) => void;
  readonly onChangeSmoothBoundaryIters: (val: number) => void;
  readonly onApplyTrim: () => void;
  readonly onChangeOffsetMm: (val: number) => void;
  readonly onChangeThicknessMm: (val: number) => void;
  readonly onChangeDirection: (dir: ScanThickenDirection) => void;
  readonly onFlipDirection: () => void;
  readonly onChangeSmoothOffsetIters: (val: number) => void;
  readonly onPreviewThicken: () => void;
  readonly onCreateSolid: () => void;
  readonly onOpenInParts: () => void;
  readonly onClose: () => void;
  readonly p1?: ScanSurfaceP1ChromeProps | undefined;
};

export type ScanSketch3dChromeProps = {
  readonly activeScanId: NodeId | null;
  readonly activeScanHasMesh: boolean;
  readonly snapMode: Scan3DSnapMode;
  readonly drawMode: 'tap' | 'stroke';
  readonly resampleSpacingMm: number;
  readonly toleranceMm: number;
  readonly closed: boolean;
  readonly points: readonly Scan3DSketchPoint[];
  readonly maxDistMm: number;
  readonly rmsDistMm: number;
  readonly withinTolPct: number;
  readonly onChangeSnapMode: (mode: Scan3DSnapMode) => void;
  readonly onChangeDrawMode: (mode: 'tap' | 'stroke') => void;
  readonly onChangeResampleSpacing: (val: number) => void;
  readonly onChangeTolerance: (val: number) => void;
  readonly onChangeClosed: (closed: boolean) => void;
  readonly onAddFreePoint: (pt: Vec3Mm) => void;
  readonly onUpdatePoint: (index: number, pt: Vec3Mm) => void;
  readonly onRemovePoint: (index: number) => void;
  readonly onClearPoints: () => void;
  readonly onCreateSketch3d: () => void;
  readonly onOpenInParts: () => void;
  readonly onClose: () => void;
  readonly p1?: ScanSurfaceP1ChromeProps | undefined;
};
