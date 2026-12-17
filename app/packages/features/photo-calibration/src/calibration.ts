import {
  applyHomography,
  homographyResidualRms,
  invertHomography,
  solveHomography,
} from './homography';
import type { DetectedMarker, Homography, Point2 } from './types';

/** Calibration of a photo: how image pixels map to millimetres on the measured plane. */
export type PhotoCalibration = {
  readonly kind: 'two-point' | 'preset' | 'fiducial';
  /** Millimetres per image pixel (local scale at the plane centre for fiducial calibrations). */
  readonly mmPerPx: number;
  /** Image px -> plane mm; `null` for a pure scale. */
  readonly imageToPlane: Homography | null;
  /** Estimated 1-sigma length error in mm for a 100 mm span. */
  readonly confidenceMm: number;
  readonly label: string;
};

/** A known object that can be used as a scale reference (all sizes in millimetres, `heightMm` is thickness). */
export type KnownObjectPreset = {
  readonly id: string;
  readonly label: string;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
};

/** Known-object scale references offered by Measure Mode. */
export const KNOWN_OBJECT_PRESETS: readonly KnownObjectPreset[] = [
  { id: 'credit-card', label: 'Credit card', lengthMm: 85.6, widthMm: 53.98, heightMm: 0.76 },
  { id: 'us-quarter', label: 'US quarter', lengthMm: 24.26, widthMm: 24.26, heightMm: 1.75 },
  { id: 'a4', label: 'A4 paper', lengthMm: 297, widthMm: 210, heightMm: 0.1 },
  { id: 'letter', label: 'US Letter paper', lengthMm: 279.4, widthMm: 215.9, heightMm: 0.1 },
  { id: 'ruler-150', label: '150 mm ruler', lengthMm: 150, widthMm: 25, heightMm: 1 },
];

/** Fiducial marker positions on a printed sheet: marker corners in sheet millimetres, clockwise from the marker's own top-left. */
export type FiducialLayout = {
  readonly markers: readonly {
    readonly id: number;
    readonly cornersMm: readonly [Point2, Point2, Point2, Point2];
  }[];
};

const DEFAULT_PICK_ERROR_PX = 1.5;

/**
 * 1-sigma length error in mm of an endpoint-to-endpoint measurement:
 * `hypot(pickErrorPx, residualRmsPx) / pixelsPerMm * sqrt(2)`. Shrinks as pixels-per-mm grows.
 */
export function scaleConfidenceMm(opts: {
  pixelsPerMm: number;
  pickErrorPx: number;
  residualRmsPx?: number;
}): number {
  return (Math.hypot(opts.pickErrorPx, opts.residualRmsPx ?? 0) / opts.pixelsPerMm) * Math.SQRT2;
}

/** Scale from two picked image points that are `knownMm` apart; `null` when the points coincide or the length is invalid. */
export function calibrationFromTwoPoints(
  a: Point2,
  b: Point2,
  knownMm: number,
  pickErrorPx = DEFAULT_PICK_ERROR_PX,
): PhotoCalibration | null {
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(px > 1e-6) || !(knownMm > 0) || !Number.isFinite(knownMm)) {
    return null;
  }
  const mmPerPx = knownMm / px;
  return {
    kind: 'two-point',
    mmPerPx,
    imageToPlane: null,
    confidenceMm: scaleConfidenceMm({ pixelsPerMm: 1 / mmPerPx, pickErrorPx }),
    label: `Two points (${knownMm.toFixed(1)} mm)`,
  };
}

/** Scale from two picked points on a known-object preset side; `null` for an unknown preset id or coincident points. */
export function calibrationFromPreset(
  presetId: string,
  a: Point2,
  b: Point2,
  side: 'length' | 'width',
  pickErrorPx = DEFAULT_PICK_ERROR_PX,
): PhotoCalibration | null {
  const preset = KNOWN_OBJECT_PRESETS.find((p) => p.id === presetId);
  if (preset === undefined) {
    return null;
  }
  const knownMm = side === 'length' ? preset.lengthMm : preset.widthMm;
  const base = calibrationFromTwoPoints(a, b, knownMm, pickErrorPx);
  if (base === null) {
    return null;
  }
  return { ...base, kind: 'preset', label: `${preset.label} (${knownMm.toFixed(1)} mm)` };
}

/** Local mm-per-pixel scale of `h` at image point `p` (sqrt of the Jacobian determinant). */
function localMmPerPx(h: Homography, p: Point2): number {
  const xp = applyHomography(h, { x: p.x + 1, y: p.y });
  const xm = applyHomography(h, { x: p.x - 1, y: p.y });
  const yp = applyHomography(h, { x: p.x, y: p.y + 1 });
  const ym = applyHomography(h, { x: p.x, y: p.y - 1 });
  const dxx = (xp.x - xm.x) / 2;
  const dxy = (xp.y - xm.y) / 2;
  const dyx = (yp.x - ym.x) / 2;
  const dyy = (yp.y - ym.y) / 2;
  return Math.sqrt(Math.abs(dxx * dyy - dxy * dyx));
}

/**
 * Plane calibration from detected fiducial markers matched to a printed-sheet layout (by id).
 * Needs at least 4 corner correspondences; residual RMS (px) feeds the confidence. `null` if the fit fails.
 */
export function calibrationFromFiducials(
  markers: readonly DetectedMarker[],
  layout: FiducialLayout,
  pickErrorPx = 0.5,
): PhotoCalibration | null {
  const src: Point2[] = [];
  const dst: Point2[] = [];
  const used = new Set<number>();
  for (const m of markers) {
    const ref = layout.markers.find((l) => l.id === m.id);
    if (ref === undefined || used.has(m.id)) {
      continue;
    }
    used.add(m.id);
    for (let i = 0; i < 4; i += 1) {
      const img = m.corners[i];
      const mm = ref.cornersMm[i];
      if (img !== undefined && mm !== undefined) {
        src.push(img);
        dst.push(mm);
      }
    }
  }
  if (src.length < 4) {
    return null;
  }
  const h = solveHomography(src, dst);
  if (h === null) {
    return null;
  }
  const inv = invertHomography(h);
  if (inv === null) {
    return null;
  }
  const xs = dst.map((p) => p.x);
  const ys = dst.map((p) => p.y);
  const centreMm = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  const mmPerPx = localMmPerPx(h, applyHomography(inv, centreMm));
  if (!(mmPerPx > 0) || !Number.isFinite(mmPerPx)) {
    return null;
  }
  const residualRmsPx = homographyResidualRms(h, src, dst) / mmPerPx;
  return {
    kind: 'fiducial',
    mmPerPx,
    imageToPlane: h,
    confidenceMm: scaleConfidenceMm({ pixelsPerMm: 1 / mmPerPx, pickErrorPx, residualRmsPx }),
    label: `Fiducial sheet (${String(used.size)} markers)`,
  };
}

/** Maps an image point to plane millimetres. */
export function imageToMm(cal: PhotoCalibration, p: Point2): Point2 {
  if (cal.imageToPlane === null) {
    return { x: p.x * cal.mmPerPx, y: p.y * cal.mmPerPx };
  }
  return applyHomography(cal.imageToPlane, p);
}

/** Straight-line distance in millimetres between two image points. */
export function distanceMm(cal: PhotoCalibration, a: Point2, b: Point2): number {
  const pa = imageToMm(cal, a);
  const pb = imageToMm(cal, b);
  return Math.hypot(pb.x - pa.x, pb.y - pa.y);
}
