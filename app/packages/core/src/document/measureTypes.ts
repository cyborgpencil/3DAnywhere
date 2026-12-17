import type { NodeId } from './ids';

/** A named length parameter (in mm) stored on the project document for CAD bridges. */
export type DocumentParameter = {
  readonly name: string;
  readonly valueMm: number;
};

/** 2D coordinate in photo pixels stored in a saved measurement entry. */
export type DocumentMeasurePoint = {
  readonly x: number;
  readonly y: number;
};

/** Measuring tool identifier supported in Measure Mode Phase 1 & Phase 2. */
export type DocumentMeasureToolId =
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

/** Calibration snapshot reduced to plain JSON for project storage. */
export type DocumentMeasureCalibration = {
  readonly kind: 'scale' | 'homography';
  readonly mmPerPx: number;
  readonly imageToPlane: readonly number[] | null;
  readonly confidenceMm: number;
  readonly label: string;
};

/** One persisted measurement entry inside a {@link DocumentMeasureSet}. */
export type DocumentMeasureEntry = {
  readonly id: number;
  readonly tool: DocumentMeasureToolId;
  readonly points: readonly DocumentMeasurePoint[];
  readonly text?: string | undefined;
};

/** Display unit for saved Measure Mode sets. */
export type DocumentMeasureUnit = 'mm' | 'in' | 'frac';

/** Display snap for saved Measure Mode sets. */
export type DocumentMeasureSnap = 'off' | '0.1mm' | '0.5mm' | '1/64in';

/** One saved Measure Mode measurement set linked to a project `ImageNode` (Schema 17). */
export type DocumentMeasureSet = {
  readonly id: string;
  readonly name: string;
  readonly photoLabel: string;
  readonly imageId: NodeId | null;
  readonly photoWidth: number;
  readonly photoHeight: number;
  readonly calibration: DocumentMeasureCalibration | null;
  readonly entries: readonly DocumentMeasureEntry[];
  readonly unit: DocumentMeasureUnit;
  readonly snap: DocumentMeasureSnap;
};
