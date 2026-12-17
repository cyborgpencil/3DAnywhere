import {
  applyHomography,
  buildFiducialSheet,
  calibrationFromFiducials,
  calibrationFromTwoPoints,
  detectMarkersAsync,
  downscaleGray,
  homographyResidualRms,
  rectifyRgba,
  rgbaToGray,
  scaleConfidenceMm,
  solveHomography,
  type DetectedMarker,
  type FiducialLayout,
  type Point2,
} from '../../photo-calibration/src/index';
import type {
  PhotoTraceCalibration,
  PhotoTraceImage,
  PhotoTraceSheetPreset,
  PhotoTraceSheetPresetId,
} from './photoTraceTypes';

const DETECT_MAX_SIDE = 1800;
const RECTIFIED_MAX_SIDE = 2000;
const RECTIFIED_MAX_PX_PER_MM = 8;
const MIN_QUAD_SIDE_PX = 8;

const DEFAULT_PRESET: PhotoTraceSheetPreset = {
  id: 'a4',
  label: 'A4 (210 × 297 mm)',
  widthMm: 210,
  heightMm: 297,
};

/** Reference sheet/card presets for fiducial markers and manual 4-corner rectification. */
export const PHOTO_TRACE_SHEET_PRESETS: readonly PhotoTraceSheetPreset[] = [
  DEFAULT_PRESET,
  { id: 'letter', label: 'Letter (215.9 × 279.4 mm)', widthMm: 215.9, heightMm: 279.4 },
  { id: 'credit-card', label: 'Card (85.6 × 54 mm)', widthMm: 85.6, heightMm: 53.98 },
  { id: 'custom', label: 'Custom (W × H mm)', widthMm: 200, heightMm: 150 },
];

export function getSheetPreset(id: PhotoTraceSheetPresetId): PhotoTraceSheetPreset {
  return PHOTO_TRACE_SHEET_PRESETS.find((p) => p.id === id) ?? DEFAULT_PRESET;
}

/** Generates a printable SVG calibration sheet (`DICT_3DA_4X4` corner markers + 100 mm bar). */
export function buildCalibrationSheetSvg(paper: 'a4' | 'letter'): {
  readonly svg: string;
  readonly filename: string;
} {
  const sheet = buildFiducialSheet({ paper });
  return {
    svg: sheet.svg,
    filename: `3da-photo-trace-sheet-${paper}.svg`,
  };
}

function scaleMarkersToPhoto(
  markers: readonly DetectedMarker[],
  scaleBack: number,
): DetectedMarker[] {
  if (scaleBack === 1) return [...markers];
  return markers.map((m) => ({
    id: m.id,
    corners: [
      { x: m.corners[0].x * scaleBack, y: m.corners[0].y * scaleBack },
      { x: m.corners[1].x * scaleBack, y: m.corners[1].y * scaleBack },
      { x: m.corners[2].x * scaleBack, y: m.corners[2].y * scaleBack },
      { x: m.corners[3].x * scaleBack, y: m.corners[3].y * scaleBack },
    ],
  }));
}

/** Detects `DICT_3DA_4X4` fiducial markers in `photo`, scaled back to full photo pixels. */
export async function detectPhotoTraceMarkers(photo: PhotoTraceImage): Promise<DetectedMarker[]> {
  const gray = rgbaToGray(photo);
  const scaled = downscaleGray(gray, DETECT_MAX_SIDE);
  const rawMarkers = await detectMarkersAsync(scaled.image);
  return scaleMarkersToPhoto(rawMarkers, 1 / scaled.scale);
}

/**
 * Calibrates a photo against a custom `FiducialLayout` (from a saved corner-tile or multi-shot
 * calibration kit) when at least one layout marker is detected.
 */
export async function calibrateFromFiducialLayout(
  photo: PhotoTraceImage,
  layout: FiducialLayout,
  widthMm: number,
  heightMm: number,
  label: string,
): Promise<{ readonly calibration: PhotoTraceCalibration | null; readonly message: string }> {
  const markers = await detectPhotoTraceMarkers(photo);
  if (markers.length === 0) {
    return {
      calibration: null,
      message: 'No markers found. Switch to 4 Corners or Scale bar.',
    };
  }
  const cal = calibrationFromFiducials(markers, layout);
  if (!cal || !cal.imageToPlane) {
    return {
      calibration: null,
      message: `Found ${String(markers.length)} marker(s); need matching tags from ${label}.`,
    };
  }
  const srcPts: Point2[] = [];
  const dstPts: Point2[] = [];
  for (const m of markers) {
    const ref = layout.markers.find((l) => l.id === m.id);
    if (!ref) continue;
    for (let i = 0; i < 4; i += 1) {
      const sp = m.corners[i];
      const dp = ref.cornersMm[i];
      if (sp && dp) {
        srcPts.push(sp);
        dstPts.push(dp);
      }
    }
  }
  const rmsMm = homographyResidualRms(cal.imageToPlane, srcPts, dstPts);
  const residualRmsPx = cal.mmPerPx > 1e-9 ? rmsMm / cal.mmPerPx : 0;
  return {
    calibration: {
      method: 'fiducial',
      label: `${label} (${String(markers.length)}/${String(layout.markers.length)} tags)`,
      mmPerPx: cal.mmPerPx,
      widthMm,
      heightMm,
      imageToPlane: cal.imageToPlane,
      residualRmsPx,
      confidenceMm: cal.confidenceMm,
      detectedMarkers: markers,
    },
    message: `Detected ${String(markers.length)}/${String(layout.markers.length)} markers (${cal.mmPerPx.toFixed(4)} mm/px).`,
  };
}

/**
 * Detects `DICT_3DA_4X4` corner markers in `photo` against the chosen sheet (`a4` or `letter`)
 * and returns a calibrated homography plus reprojection RMS and estimated `± mm` error.
 */
export async function calibrateFromFiducialMarkers(
  photo: PhotoTraceImage,
  paper: 'a4' | 'letter',
): Promise<{ readonly calibration: PhotoTraceCalibration | null; readonly message: string }> {
  const sheet = buildFiducialSheet({ paper });
  return calibrateFromFiducialLayout(
    photo,
    sheet.layout,
    sheet.paperMm.width,
    sheet.paperMm.height,
    paper.toUpperCase(),
  );
}

/**
 * Calibrates from 4 manually picked photo corners `[TL, TR, BR, BL]` corresponding to a known
 * rectangle `widthMm × heightMm`.
 */
export function calibrateFromManualQuad(
  cornersPx: readonly [Point2, Point2, Point2, Point2],
  widthMm: number,
  heightMm: number,
): PhotoTraceCalibration | null {
  if (!(widthMm > 0 && heightMm > 0) || !Number.isFinite(widthMm) || !Number.isFinite(heightMm)) {
    return null;
  }
  for (let i = 0; i < 4; i += 1) {
    const a = cornersPx[i];
    const b = cornersPx[(i + 1) % 4];
    if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < MIN_QUAD_SIDE_PX) return null;
  }
  const dst: Point2[] = [
    { x: 0, y: 0 },
    { x: widthMm, y: 0 },
    { x: widthMm, y: heightMm },
    { x: 0, y: heightMm },
  ];
  const h = solveHomography([...cornersPx], dst);
  if (!h) return null;

  const centerPx = {
    x: (cornersPx[0].x + cornersPx[1].x + cornersPx[2].x + cornersPx[3].x) / 4,
    y: (cornersPx[0].y + cornersPx[1].y + cornersPx[2].y + cornersPx[3].y) / 4,
  };
  const p1 = applyHomography(h, centerPx);
  const p2 = applyHomography(h, { x: centerPx.x + 1, y: centerPx.y });
  const p3 = applyHomography(h, { x: centerPx.x, y: centerPx.y + 1 });
  const area = Math.abs((p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x));
  const mmPerPx = Math.sqrt(area);
  if (!(mmPerPx > 0) || !Number.isFinite(mmPerPx)) return null;

  const residualRmsPx = homographyResidualRms(h, [...cornersPx], dst) / mmPerPx;
  return {
    method: 'manual-quad',
    label: `4 Corners (${widthMm.toFixed(1)} × ${heightMm.toFixed(1)} mm)`,
    mmPerPx,
    widthMm,
    heightMm,
    imageToPlane: h,
    residualRmsPx,
    confidenceMm: scaleConfidenceMm({
      pixelsPerMm: 1 / mmPerPx,
      pickErrorPx: 1.5,
      residualRmsPx,
    }),
    detectedMarkers: [],
  };
}

/** Calibrates uniform `1:1` scale from two clicked points with a known distance in millimetres. */
export function calibrateFromScaleBar(
  a: Point2,
  b: Point2,
  knownMm: number,
  photoWidthPx: number,
  photoHeightPx: number,
): PhotoTraceCalibration | null {
  const base = calibrationFromTwoPoints(a, b, knownMm);
  if (!base) return null;
  return {
    method: 'scale-bar',
    label: `Scale bar (${knownMm.toFixed(1)} mm)`,
    mmPerPx: base.mmPerPx,
    widthMm: photoWidthPx * base.mmPerPx,
    heightMm: photoHeightPx * base.mmPerPx,
    imageToPlane: null,
    residualRmsPx: 0,
    confidenceMm: base.confidenceMm,
    detectedMarkers: [],
  };
}

/**
 * Produces a rectified `1:1` mm RGBA image ready for contour extraction (`pxPerMm` is uniform and
 * capped so the longest output dimension is `<= 2000 px`).
 */
export function rectifyPhotoToMm(
  photo: PhotoTraceImage,
  cal: PhotoTraceCalibration,
): {
  readonly image: PhotoTraceImage;
  readonly pxPerMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
} {
  const longestMm = Math.max(cal.widthMm, cal.heightMm, 1);
  const maxPxPerMm = RECTIFIED_MAX_SIDE / longestMm;
  const nativePxPerMm = cal.mmPerPx > 1e-6 ? 1 / cal.mmPerPx : 4;
  const pxPerMm = Math.max(1, Math.min(RECTIFIED_MAX_PX_PER_MM, maxPxPerMm, nativePxPerMm));

  if (cal.imageToPlane === null) {
    const scale = pxPerMm * cal.mmPerPx;
    const outW = Math.max(1, Math.round(photo.width * scale));
    const outH = Math.max(1, Math.round(photo.height * scale));
    const out = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0; y < outH; y += 1) {
      const sy = Math.min(photo.height - 1, Math.floor(y / scale));
      for (let x = 0; x < outW; x += 1) {
        const sx = Math.min(photo.width - 1, Math.floor(x / scale));
        const si = (sy * photo.width + sx) * 4;
        const di = (y * outW + x) * 4;
        out[di] = photo.data[si] ?? 255;
        out[di + 1] = photo.data[si + 1] ?? 255;
        out[di + 2] = photo.data[si + 2] ?? 255;
        out[di + 3] = photo.data[si + 3] ?? 255;
      }
    }
    return {
      image: { width: outW, height: outH, data: out, label: `${photo.label} (scaled)` },
      pxPerMm: outW / Math.max(1e-6, cal.widthMm),
      widthMm: cal.widthMm,
      heightMm: cal.heightMm,
    };
  }

  const warped = rectifyRgba(photo, cal.imageToPlane, {
    pxPerMm,
    widthMm: cal.widthMm,
    heightMm: cal.heightMm,
  });
  return {
    image: {
      width: warped.width,
      height: warped.height,
      data: warped.data,
      label: `${photo.label} (rectified)`,
    },
    pxPerMm,
    widthMm: cal.widthMm,
    heightMm: cal.heightMm,
  };
}
