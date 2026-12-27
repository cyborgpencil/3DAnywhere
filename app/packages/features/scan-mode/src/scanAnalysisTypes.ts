import type { BasePlaneName, NodeId, ScanTransform, Vec3, Vec3Mm } from '@3da/core';
import type { ScanMeshData } from './scanTypes';

export type ScanAnalysisTab =
  | 'deviation'
  | 'clearance'
  | 'interference'
  | 'thickness'
  | 'zebra'
  | 'curvature'
  | 'draft'
  | 'undercut'
  | 'overhang';
export type ScanHeatmapPalette = 'cb-diverging' | 'high-contrast';
export type ScanDirectionChoice = {
  readonly id: string;
  readonly label: string;
  readonly dir: Vec3;
};

export type ScanAnalysisSourceItem = {
  readonly id: string;
  readonly label: string;
  readonly kind: 'scan' | 'body';
  readonly mesh: ScanMeshData;
  readonly transform?: ScanTransform | undefined;
};

export type ScanSectionCutSpec = {
  readonly enabled: boolean;
  readonly plane: BasePlaneName;
  readonly offsetMm: number;
  readonly flip: boolean;
};

export type ScanAnalysisPin = {
  readonly id: string;
  readonly positionMm: Vec3Mm;
  readonly label: string;
  readonly valueMm: number;
  readonly kind: 'probe' | 'worst-pos' | 'worst-neg' | 'interference' | 'low-clr' | 'thin-wall';
};

export type ScanLegendStop = {
  readonly valueLabel: string;
  readonly colorHex: string;
};

export type ScanDeviationOptions = {
  readonly toleranceMm: number;
  readonly maxRangeMm?: number | undefined;
  readonly palette?: ScanHeatmapPalette | undefined;
  readonly sourceTransform?: ScanTransform | undefined;
  readonly targetTransform?: ScanTransform | undefined;
  readonly sourceTriangleFilter?: ReadonlySet<number> | undefined;
};

export type ScanDeviationResult = {
  readonly minMm: number;
  readonly maxMm: number;
  readonly rmsMm: number;
  readonly p95Mm: number;
  readonly withinTolPct: number;
  readonly sampleCount: number;
  readonly signedMode: 'signed' | 'unsigned-open';
  readonly signConvention: string;
  readonly warning: string | null;
  readonly vertexColors: Float32Array;
  readonly valuesMm: Float32Array;
  readonly worstPosPt: Vec3Mm | null;
  readonly worstPosMm: number;
  readonly worstNegPt: Vec3Mm | null;
  readonly worstNegMm: number;
  readonly legendStops: readonly ScanLegendStop[];
  readonly maxRangeMm: number;
};

export type ScanClearanceOptions = {
  readonly targetClearanceMm: number;
  readonly mode?: 'clearance' | 'interference' | undefined;
  readonly palette?: ScanHeatmapPalette | undefined;
  readonly sourceTransform?: ScanTransform | undefined;
  readonly targetTransform?: ScanTransform | undefined;
  readonly sourceTriangleFilter?: ReadonlySet<number> | undefined;
  readonly volumeSamples?: number | undefined;
};

export type ScanClearanceResult = {
  readonly minClearanceMm: number;
  readonly maxClearanceMm: number;
  readonly interferenceVertexCount: number;
  readonly lowClearanceVertexCount: number;
  readonly safeVertexCount: number;
  readonly uncertainOpenCount: number;
  readonly targetClosed: boolean;
  readonly bothClosed: boolean;
  readonly estimatedIntersectionVolumeMm3: number;
  readonly warning: string | null;
  readonly vertexColors: Float32Array;
  readonly valuesMm: Float32Array;
  readonly worstInterferencePt: Vec3Mm | null;
  readonly worstInterferenceMm: number;
  readonly worstLowClearancePt: Vec3Mm | null;
  readonly worstLowClearanceMm: number;
  readonly legendStops: readonly ScanLegendStop[];
};

export type ScanWallThicknessOptions = {
  readonly minWallMm: number;
  readonly maxWallMm?: number | undefined;
  readonly palette?: ScanHeatmapPalette | undefined;
  readonly sourceTransform?: ScanTransform | undefined;
  readonly sourceTriangleFilter?: ReadonlySet<number> | undefined;
};

export type ScanWallThicknessResult = {
  readonly minThicknessMm: number;
  readonly maxThicknessMm: number;
  readonly meanThicknessMm: number;
  readonly thinVertexCount: number;
  readonly thinPct: number;
  readonly sampleCount: number;
  readonly openRayMissCount: number;
  readonly warning: string | null;
  readonly vertexColors: Float32Array;
  readonly valuesMm: Float32Array;
  readonly thinnestPt: Vec3Mm | null;
  readonly legendStops: readonly ScanLegendStop[];
};

export type ScanAnalysisOverlayState = {
  readonly pins: readonly ScanAnalysisPin[];
  readonly probeActive: boolean;
  readonly cutHandle: {
    readonly originMm: Vec3Mm;
    readonly normal: Vec3;
    readonly offsetMm: number;
    readonly plane: BasePlaneName;
  } | null;
  readonly directionHandle?:
    | {
        readonly originMm: Vec3Mm;
        readonly dir: Vec3;
        readonly label: string;
      }
    | null
    | undefined;
};

export type ScanAnalysisChromeProps = {
  readonly tab: ScanAnalysisTab;
  readonly sources: readonly ScanAnalysisSourceItem[];
  readonly sourceId: string | null;
  readonly targetId: string | null;
  readonly selectionSets: readonly { readonly id: string; readonly name: string }[];
  readonly regionSetId: string | null;
  readonly toleranceMm: number;
  readonly targetClearanceMm: number;
  readonly minWallMm: number;
  readonly palette: ScanHeatmapPalette;
  readonly sectionCut: ScanSectionCutSpec;
  readonly cutMinMm: number;
  readonly cutMaxMm: number;
  readonly probeActive: boolean;
  readonly hasActiveHeatmap: boolean;
  readonly deviationResult: ScanDeviationResult | null;
  readonly clearanceResult: ScanClearanceResult | null;
  readonly thicknessResult: ScanWallThicknessResult | null;
  readonly pinCount: number;
  readonly error: string | null;
  readonly onChangeTab: (tab: ScanAnalysisTab) => void;
  readonly onChangeSourceId: (id: string) => void;
  readonly onChangeTargetId: (id: string) => void;
  readonly onChangeRegionSetId: (id: string | null) => void;
  readonly onChangeToleranceMm: (mm: number) => void;
  readonly onChangeTargetClearanceMm: (mm: number) => void;
  readonly onChangeMinWallMm: (mm: number) => void;
  readonly onChangePalette: (palette: ScanHeatmapPalette) => void;
  readonly onChangeSectionCut: (spec: ScanSectionCutSpec) => void;
  readonly onToggleProbe: () => void;
  readonly onPinWorst: () => void;
  readonly onClearPins: () => void;
  readonly onClearHeatmap: () => void;
  readonly onOpenInParts: () => void;
  readonly onClose: () => void;
  // F6.6 Quality & Manufacturability Analysis props
  readonly quality?: ScanAnalysisQualitySlice | undefined;
};

export type ScanAnalysisQualitySlice = {
  readonly zebraStripeCount: number;
  readonly zebraAngleDeg: number;
  readonly zebraCreaseDeg: number;
  readonly curvatureMode: 'mean' | 'gaussian';
  readonly directionChoices: readonly ScanDirectionChoice[];
  readonly directionId: string;
  readonly directionFlip: boolean;
  readonly draftThresholdDeg: number;
  readonly overhangThresholdDeg: number;
  readonly summaryText: string | null;
  readonly legendStops: readonly ScanLegendStop[];
  readonly onChangeZebraStripeCount: (v: number) => void;
  readonly onChangeZebraAngleDeg: (v: number) => void;
  readonly onChangeZebraCreaseDeg: (v: number) => void;
  readonly onChangeCurvatureMode: (v: 'mean' | 'gaussian') => void;
  readonly onChangeDirectionId: (id: string) => void;
  readonly onToggleDirectionFlip: () => void;
  readonly onChangeDraftThresholdDeg: (v: number) => void;
  readonly onChangeOverhangThresholdDeg: (v: number) => void;
};

export type ScanAnalysisComputeMeta = {
  readonly activeScanId: NodeId | null;
};
