import type { Homography, PhotoCalibration, Point2 } from '../../photo-calibration/src/index';
import type { MeasureEntry, MeasurePhoto, MeasureSnap, MeasureUnit } from './measureTypes';

/**
 * Ports the app injects into Measure Mode so the feature package never imports another feature
 * or the document store directly (feature boundary rule). Implemented in `app/src/measure/`.
 */

/** A calibration reduced to plain JSON for storage in the project. */
export type SavedCalibration = {
  readonly kind: PhotoCalibration['kind'];
  readonly mmPerPx: number;
  readonly imageToPlane: Homography | null;
  readonly confidenceMm: number;
  readonly label: string;
};

/** One measurement set saved per photo in the project (Phase 2, schemaVersion bump). */
export type SavedMeasureSet = {
  readonly id: string;
  readonly name: string;
  /** Label shown in the sets list (usually the photo file name). */
  readonly photoLabel: string;
  /** Id of the project image (ImageNode) that holds the photo bytes, or `null` when not stored. */
  readonly imageId: string | null;
  readonly photoWidth: number;
  readonly photoHeight: number;
  readonly calibration: SavedCalibration | null;
  readonly entries: readonly MeasureEntry[];
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
};

/** Everything the chrome hands over to save the current session as a set. */
export type SaveMeasureSetInput = {
  readonly id: string | null;
  readonly name: string;
  readonly photo: MeasurePhoto;
  readonly calibration: PhotoCalibration | null;
  readonly entries: readonly MeasureEntry[];
  readonly unit: MeasureUnit;
  readonly snap: MeasureSnap;
};

/** A named length parameter stored in the project. */
export type NamedParameter = {
  readonly name: string;
  readonly valueMm: number;
};

/** Photo plus measured geometry handed to Draw (all lengths in mm, y down in photo space). */
export type DrawSendPayload = {
  readonly photo: MeasurePhoto;
  /** Pixels per millimetre of `photo` (a pure-scale or rectified photo). */
  readonly pxPerMm: number;
  /** Measured polylines in photo pixels (circles are sampled loops), `closed` marks loops. */
  readonly paths: readonly { readonly pts: readonly Point2[]; readonly closed: boolean }[];
};

/** A scan available for scale calibration. */
export type ScanInfo = { readonly id: string; readonly name: string; readonly pointCount: number };

/** Scan positions (flat xyz in scan units) for the point picker. */
export type ScanPointData = {
  readonly positions: Float32Array;
  readonly bounds: {
    readonly min: readonly [number, number, number];
    readonly max: readonly [number, number, number];
  };
};

export type MeasureHostPorts = {
  readonly sets: {
    readonly list: () => readonly SavedMeasureSet[];
    readonly subscribe: (listener: () => void) => () => void;
    readonly save: (input: SaveMeasureSetInput) => Promise<string>;
    readonly load: (
      id: string,
    ) => Promise<{ readonly photo: MeasurePhoto; readonly set: SavedMeasureSet } | null>;
    readonly rename: (id: string, name: string) => void;
    readonly remove: (id: string) => void;
  };
  readonly params: {
    readonly list: () => readonly NamedParameter[];
    readonly subscribe: (listener: () => void) => () => void;
    readonly set: (name: string, valueMm: number) => void;
    readonly remove: (name: string) => void;
  };
  readonly draw: {
    readonly send: (
      payload: DrawSendPayload,
    ) => Promise<{ readonly ok: boolean; readonly message: string }>;
  };
  readonly scans: {
    readonly list: () => readonly ScanInfo[];
    readonly points: (id: string) => Promise<ScanPointData | null>;
    /** Multiplies the scan's scale uniformly by `factor` (one undo step). */
    readonly scale: (id: string, factor: number) => void;
  };
};
