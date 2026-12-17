import {
  buildFiducialSheet,
  calibrationFromFiducials,
  calibrationFromPreset,
  calibrationFromTwoPoints,
  detectMarkersAsync,
  downscaleGray,
  rectifyRgba,
  rgbaToGray,
  type DetectedMarker,
  type PhotoCalibration,
  type Point2,
} from '../../photo-calibration/src/index';
import type { MeasurePhoto, MeasureState } from './measureTypes';

/** Longest photo side used for marker detection (detection is scale-tolerant, so keep it quick). */
const DETECT_MAX_SIDE = 1800;

/** Longest side of a rectified photo in pixels. */
const RECTIFIED_MAX_SIDE = 3200;

/** Highest resolution used for a rectified photo, in pixels per millimetre. */
const RECTIFIED_MAX_PX_PER_MM = 10;

/** Builds a calibration from the two picked points and the known length typed by the user. */
export function calibrateFromPicks(state: MeasureState): PhotoCalibration | null {
  const [a, b] = state.calPoints;
  if (!a || !b) return null;
  if (state.calMethod === 'preset') {
    return calibrationFromPreset(state.presetId, a, b, state.presetSide);
  }
  if (!(state.knownMm > 0)) return null;
  return calibrationFromTwoPoints(a, b, state.knownMm);
}

/** Outcome of a fiducial-sheet detection attempt. */
export type FiducialResult = {
  readonly calibration: PhotoCalibration | null;
  readonly markerCount: number;
  readonly message: string;
};

/** Finds the printed marker sheet in the photo (lazy worker) and calibrates from its corners. */
export async function calibrateFromSheet(
  photo: MeasurePhoto,
  paper: 'a4' | 'letter',
): Promise<FiducialResult> {
  const gray = rgbaToGray(photo);
  const { image, scale } = downscaleGray(gray, DETECT_MAX_SIDE);
  const found = await detectMarkersAsync(image);
  const back = (c: Point2): Point2 => ({ x: c.x / scale, y: c.y / scale });
  const markers: DetectedMarker[] = found.map((marker) => ({
    id: marker.id,
    corners: [
      back(marker.corners[0]),
      back(marker.corners[1]),
      back(marker.corners[2]),
      back(marker.corners[3]),
    ],
  }));
  if (markers.length === 0) {
    return {
      calibration: null,
      markerCount: 0,
      message:
        'No markers found. Print the sheet, lay it flat beside the part, and retake the photo in good light.',
    };
  }
  const { layout } = buildFiducialSheet({ paper });
  const calibration = calibrationFromFiducials(markers, layout);
  if (!calibration) {
    return {
      calibration: null,
      markerCount: markers.length,
      message: `Found ${markers.length.toString()} marker(s); at least one full marker with a visible border is needed.`,
    };
  }
  return {
    calibration,
    markerCount: markers.length,
    message: `Found ${markers.length.toString()} of 4 markers.`,
  };
}

/**
 * Flattens the photo to a straight-on, true-scale view of the sheet plane (4-corner rectification).
 * The result is a pure-scale photo, so later measurements need no perspective maths.
 */
export function rectifyToSheet(
  photo: MeasurePhoto,
  calibration: PhotoCalibration,
  paper: 'a4' | 'letter',
): { readonly photo: MeasurePhoto; readonly calibration: PhotoCalibration } | null {
  if (!calibration.imageToPlane) return null;
  const { paperMm } = buildFiducialSheet({ paper });
  const pxPerMm = Math.min(
    RECTIFIED_MAX_PX_PER_MM,
    RECTIFIED_MAX_SIDE / Math.max(paperMm.width, paperMm.height),
  );
  const out = rectifyRgba(photo, calibration.imageToPlane, {
    pxPerMm,
    widthMm: paperMm.width,
    heightMm: paperMm.height,
  });
  const next: MeasurePhoto = {
    width: out.width,
    height: out.height,
    data: out.data,
    label: `${photo.label} (rectified)`,
  };
  const flat: PhotoCalibration = {
    kind: 'fiducial',
    mmPerPx: 1 / pxPerMm,
    imageToPlane: null,
    confidenceMm: calibration.confidenceMm,
    label: `${calibration.label}, rectified`,
  };
  return { photo: next, calibration: flat };
}

/** Saves the printable fiducial sheet as an SVG file (print it at 100 percent scale). */
export function downloadFiducialSheet(paper: 'a4' | 'letter'): string {
  const { svg } = buildFiducialSheet({ paper });
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const name = `3da-calibration-sheet-${paper}.svg`;
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
  return name;
}
