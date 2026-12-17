import type { DetectedMarker, Homography, Point2 } from '../../photo-calibration/src/index';

export type PhotoTraceImage = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  readonly label: string;
};

export type PhotoTraceCalMethod = 'fiducial' | 'manual-quad' | 'scale-bar';

export type PhotoTraceSheetPresetId = 'a4' | 'letter' | 'credit-card' | 'custom';

export type PhotoTraceSheetPreset = {
  readonly id: PhotoTraceSheetPresetId;
  readonly label: string;
  readonly widthMm: number;
  readonly heightMm: number;
};

export type PhotoTraceCalibration = {
  readonly method: PhotoTraceCalMethod;
  readonly label: string;
  readonly mmPerPx: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly imageToPlane: Homography | null;
  readonly residualRmsPx: number;
  readonly confidenceMm: number;
  readonly detectedMarkers: readonly DetectedMarker[];
};

export type PhotoTraceContourMode = 'outside' | 'inside' | 'all' | 'centerline';

export type PhotoTraceSeedKind = 'fg' | 'bg';

export type PhotoTraceSeed = {
  readonly xMm: number;
  readonly yMm: number;
  readonly kind: PhotoTraceSeedKind;
};

export type PhotoTraceCurveFitMode = 'cad' | 'polyline';

export type PhotoTraceAiPackStatus = 'not-installed' | 'downloading' | 'installed' | 'error';

export type PhotoTraceParams = {
  readonly thresholdPct: number;
  readonly contrastPct: number;
  readonly invert: boolean;
  readonly contourMode: PhotoTraceContourMode;
  readonly simplifyMm: number;
  readonly ignoreSpecksPx: number;
  readonly aiOutlineEnabled: boolean;
  readonly shadowCleanup: boolean;
  readonly foregroundSeeds: readonly PhotoTraceSeed[];
  readonly curveFitMode: PhotoTraceCurveFitMode;
  readonly curveToleranceMm: number;
  readonly zOffsetMm: number;
  readonly cameraHeightMm: number;
};

export type PhotoTracePathKind = 'outside' | 'inside' | 'centerline';

export type PhotoTracePathMm = {
  readonly kind: PhotoTracePathKind;
  readonly closed: boolean;
  /** Y-down plane coordinates in millimetres `[0..widthMm] x [0..heightMm]` (for SVG & rectified preview). */
  readonly pointsMm: readonly Point2[];
  /** Y-up sketch coordinates in millimetres centered at `(0, 0)`. */
  readonly sketchPointsMm: readonly Point2[];
};

export type PhotoTracePrimitive =
  | {
      readonly kind: 'line';
      readonly pathKind: PhotoTracePathKind;
      readonly a: Point2;
      readonly b: Point2;
    }
  | {
      readonly kind: 'circle';
      readonly pathKind: PhotoTracePathKind;
      readonly center: Point2;
      readonly radiusMm: number;
    }
  | {
      readonly kind: 'arc';
      readonly pathKind: PhotoTracePathKind;
      readonly start: Point2;
      readonly mid: Point2;
      readonly end: Point2;
      readonly center: Point2;
      readonly radiusMm: number;
      readonly sweepRad: number;
    }
  | {
      readonly kind: 'spline';
      readonly pathKind: PhotoTracePathKind;
      readonly controlPoints: readonly Point2[];
      readonly closed: boolean;
    };

export type PhotoTraceResult = {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly paths: readonly PhotoTracePathMm[];
  readonly primitives: readonly PhotoTracePrimitive[];
  readonly outsideCount: number;
  readonly insideCount: number;
  readonly centerlineCount: number;
  readonly lineCount: number;
  readonly arcCount: number;
  readonly circleCount: number;
  readonly splineCount: number;
  readonly nodeCount: number;
  readonly spanWidthMm: number;
  readonly spanHeightMm: number;
  readonly parallaxScale: number;
  readonly aiOutlineUsed: boolean;
  readonly aiConfidencePct: number | null;
};

export const DEFAULT_PHOTO_TRACE_PARAMS: PhotoTraceParams = {
  thresholdPct: 50,
  contrastPct: 20,
  invert: false,
  contourMode: 'all',
  simplifyMm: 0.25,
  ignoreSpecksPx: 16,
  aiOutlineEnabled: false,
  shadowCleanup: true,
  foregroundSeeds: [],
  curveFitMode: 'cad',
  curveToleranceMm: 0.35,
  zOffsetMm: 0,
  cameraHeightMm: 350,
};

export type PhotoTraceCalibrationKitKind = 'scale-bar' | 'corner-tiles' | 'multi-shot-grid';

export type PhotoTraceCalibrationKit = {
  readonly id: string;
  readonly name: string;
  readonly kind: PhotoTraceCalibrationKitKind;
  readonly builtIn: boolean;
  readonly caliperVerified: boolean;
  readonly barLengthMm: number;
  readonly barWidthMm: number;
  readonly barThicknessMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly markerSizeMm: number;
  readonly marginMm: number;
  readonly tileThicknessMm: number;
  readonly gridCols: number;
  readonly gridRows: number;
  readonly markerIds: readonly number[];
};

export type PhotoTraceStitchShot = {
  readonly id: string;
  readonly label: string;
  readonly photo: PhotoTraceImage;
  readonly markers?: readonly DetectedMarker[] | undefined;
};

export type PhotoTraceStitchedShotSummary = {
  readonly id: string;
  readonly label: string;
  readonly markerIds: readonly number[];
  readonly residualMm: number;
  readonly viaSharedMarkerIds: readonly number[];
};

export type PhotoTraceStitchResult = {
  readonly image: PhotoTraceImage;
  readonly pxPerMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly shots: readonly PhotoTraceStitchedShotSummary[];
  readonly sharedMarkerIds: readonly number[];
  readonly stitchRmsMm: number;
  readonly confidenceMm: number;
};

export type PhotoTraceKitStlExport = {
  readonly stl: Uint8Array;
  readonly filename: string;
  readonly triangleCount: number;
  readonly boundsMm: {
    readonly width: number;
    readonly height: number;
    readonly thickness: number;
  };
};
