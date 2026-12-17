import type { LensProfile, PhotoCalibration, Point2 } from '../../photo-calibration/src/index';
import type { ScaleCheckSnapshot } from './multiPhotoCheck';

/** Measuring tools shown on the Measure rail. */
export type MeasureToolId =
  | 'p2p'
  | 'polyline'
  | 'circle'
  | 'hole2hole'
  | 'bolt'
  | 'angle'
  | 'area'
  | 'box'
  | 'arc'
  | 'fillet'
  | 'count'
  | 'note';

/** Display unit for lengths. `frac` is inches shown as the nearest reduced 1/64 fraction. */
export type MeasureUnit = 'mm' | 'in' | 'frac';

/** Display rounding applied to measured lengths. */
export type MeasureSnap = 'off' | '0.1mm' | '0.5mm' | '1/64in';

/** How the photo scale is calibrated. */
export type CalibrationMethod = 'two-point' | 'preset' | 'fiducial';

/** Which half of the panel flow is active. */
export type MeasureStep = 'calibrate' | 'measure';

/** A photo held in memory as RGBA pixels (camera frame or opened file). */
export type MeasurePhoto = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
  readonly label: string;
};

/** One saved measurement: its tool and the picked points in photo pixels. */
export type MeasureEntry = {
  readonly id: number;
  readonly tool: MeasureToolId;
  readonly points: readonly Point2[];
  /** Callout text of a `note` entry. */
  readonly text?: string;
};

/** Everything the Measure Mode session remembers while the app stays open. */
export type MeasureState = {
  readonly cameraOn: boolean;
  readonly photo: MeasurePhoto | null;
  readonly step: MeasureStep;
  readonly calMethod: CalibrationMethod;
  readonly presetId: string;
  readonly presetSide: 'length' | 'width';
  readonly knownMm: number;
  readonly paper: 'a4' | 'letter';
  readonly calPoints: readonly Point2[];
  readonly calibration: PhotoCalibration | null;
  readonly tool: MeasureToolId | null;
  readonly pending: readonly Point2[];
  readonly entries: readonly MeasureEntry[];
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
  readonly edgeSnap: boolean;
  /** Text typed for the next `note` callout. */
  readonly noteText: string;
  /** Raised-face parallax Z offset above the reference plane (mm, 0 disables). */
  readonly parallaxZMm: number;
  /** Approximate camera height above the reference plane for parallax compensation (mm). */
  readonly cameraHeightMm: number;
  /** Saved camera lens distortion profile, or `null` when none is loaded. */
  readonly lensProfile: LensProfile | null;
  /** Whether the loaded lens distortion profile is applied during measuring. */
  readonly lensEnabled: boolean;
  /** Currently loaded/saved project measurement set id, or `null` if unsaved. */
  readonly activeSetId: string | null;
  /** Name used when saving the current session as a project measurement set. */
  readonly activeSetName: string;
  /** Pinned measurement from another photo for multi-photo scale checking (kept across photo switch). */
  readonly scaleCheckRef: ScaleCheckSnapshot | null;
  /** True while picking the 4 floor-height points (ref base/top, target base/top). */
  readonly floorHeightPicking: boolean;
  readonly floorHeightPoints: readonly Point2[];
  readonly floorRefHeightMm: number;
  readonly floorUsePerspective: boolean;
  readonly status: string;
  readonly nextId: number;
};

/** Calibration picks needed before the scale can be computed. */
export const CALIBRATION_PICKS: Readonly<Record<CalibrationMethod, number>> = {
  'two-point': 2,
  preset: 2,
  fiducial: 0,
};
