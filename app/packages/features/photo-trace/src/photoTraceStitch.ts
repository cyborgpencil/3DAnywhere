import {
  applyHomography,
  homographyResidualRms,
  invertHomography,
  scaleConfidenceMm,
  solveHomography,
  type DetectedMarker,
  type FiducialLayout,
  type Homography,
  type Point2,
} from '../../photo-calibration/src/index';
import { detectPhotoTraceMarkers } from './photoTraceCalibrate';
import type {
  PhotoTraceImage,
  PhotoTraceStitchedShotSummary,
  PhotoTraceStitchResult,
  PhotoTraceStitchShot,
} from './photoTraceTypes';

const MAX_STITCH_SIDE_PX = 2400;
const MAX_STITCH_PX_PER_MM = 8;

type DetectedShot = {
  readonly shot: PhotoTraceStitchShot;
  readonly markers: readonly DetectedMarker[];
};

type RegisteredShot = {
  readonly shot: PhotoTraceStitchShot;
  readonly markers: readonly DetectedMarker[];
  readonly photoToWorld: Homography;
  readonly residualMm: number;
  readonly viaSharedMarkerIds: readonly number[];
};

function solveShotWithWorldMarkers(
  markers: readonly DetectedMarker[],
  worldMarkers: ReadonlyMap<number, readonly [Point2, Point2, Point2, Point2]>,
): {
  readonly homography: Homography;
  readonly sharedMarkerIds: readonly number[];
  readonly residualMm: number;
} | null {
  const srcPts: Point2[] = [];
  const dstPts: Point2[] = [];
  const sharedMarkerIds: number[] = [];
  for (const m of markers) {
    const worldCorners = worldMarkers.get(m.id);
    if (!worldCorners) continue;
    sharedMarkerIds.push(m.id);
    for (let i = 0; i < 4; i += 1) {
      const sp = m.corners[i];
      const dp = worldCorners[i];
      if (sp && dp) {
        srcPts.push(sp);
        dstPts.push(dp);
      }
    }
  }
  if (srcPts.length < 4) return null;
  const homography = solveHomography(srcPts, dstPts);
  if (!homography) return null;
  const residualMm = homographyResidualRms(homography, srcPts, dstPts);
  return { homography, sharedMarkerIds, residualMm };
}

function projectMarkersToWorld(
  markers: readonly DetectedMarker[],
  photoToWorld: Homography,
  worldMarkers: Map<number, readonly [Point2, Point2, Point2, Point2]>,
): void {
  for (const m of markers) {
    if (worldMarkers.has(m.id)) continue;
    worldMarkers.set(m.id, [
      applyHomography(photoToWorld, m.corners[0]),
      applyHomography(photoToWorld, m.corners[1]),
      applyHomography(photoToWorld, m.corners[2]),
      applyHomography(photoToWorld, m.corners[3]),
    ]);
  }
}

function registerRemainingBySharedMarkers(
  pending: DetectedShot[],
  worldMarkers: Map<number, readonly [Point2, Point2, Point2, Point2]>,
  registered: RegisteredShot[],
): string | null {
  while (pending.length > 0) {
    let bestIndex = -1;
    let bestSharedCount = 0;
    for (let i = 0; i < pending.length; i += 1) {
      const candidate = pending[i];
      if (!candidate) continue;
      const shared = candidate.markers.filter((m) => worldMarkers.has(m.id)).length;
      if (shared > bestSharedCount) {
        bestSharedCount = shared;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) {
      const labels = pending.map((p) => p.shot.label).join(', ');
      return `Cannot stitch ${labels}: each additional shot must share at least 1 fiducial marker ID with earlier shots.`;
    }
    const [next] = pending.splice(bestIndex, 1);
    if (!next) continue;
    const solved = solveShotWithWorldMarkers(next.markers, worldMarkers);
    if (!solved) {
      return `Could not compute stitch homography for ${next.shot.label}.`;
    }
    projectMarkersToWorld(next.markers, solved.homography, worldMarkers);
    registered.push({
      shot: next.shot,
      markers: next.markers,
      photoToWorld: solved.homography,
      residualMm: solved.residualMm,
      viaSharedMarkerIds: solved.sharedMarkerIds,
    });
  }
  return null;
}

function registerShotsIntoWorld(
  detected: readonly DetectedShot[],
  options: {
    readonly markerSizeMm: number;
    readonly kitLayout?: FiducialLayout | undefined;
  },
):
  | { readonly ok: true; readonly registered: readonly RegisteredShot[] }
  | { readonly ok: false; readonly message: string } {
  const worldMarkers = new Map<number, readonly [Point2, Point2, Point2, Point2]>();
  const registered: RegisteredShot[] = [];
  const pending = [...detected];

  if (options.kitLayout && options.kitLayout.markers.length > 0) {
    for (const lm of options.kitLayout.markers) {
      worldMarkers.set(lm.id, lm.cornersMm);
    }
    for (let i = pending.length - 1; i >= 0; i -= 1) {
      const item = pending[i];
      if (!item) continue;
      const solved = solveShotWithWorldMarkers(item.markers, worldMarkers);
      if (solved) {
        pending.splice(i, 1);
        projectMarkersToWorld(item.markers, solved.homography, worldMarkers);
        registered.unshift({
          shot: item.shot,
          markers: item.markers,
          photoToWorld: solved.homography,
          residualMm: solved.residualMm,
          viaSharedMarkerIds: solved.sharedMarkerIds,
        });
      }
    }
  }

  if (registered.length === 0) {
    const first = pending.shift();
    if (!first || first.markers.length === 0) {
      return { ok: false, message: 'First shot has no detected DICT_3DA_4X4 markers.' };
    }
    const anchor = [...first.markers].sort((a, b) => a.id - b.id)[0] ?? first.markers[0];
    if (!anchor) return { ok: false, message: 'Missing anchor marker in first shot.' };
    const s = Math.max(4, options.markerSizeMm);
    worldMarkers.set(anchor.id, [
      { x: 0, y: 0 },
      { x: s, y: 0 },
      { x: s, y: s },
      { x: 0, y: s },
    ]);
    const solved = solveShotWithWorldMarkers(first.markers, worldMarkers);
    if (!solved) return { ok: false, message: `Could not anchor ${first.shot.label}.` };
    projectMarkersToWorld(first.markers, solved.homography, worldMarkers);
    registered.push({
      shot: first.shot,
      markers: first.markers,
      photoToWorld: solved.homography,
      residualMm: solved.residualMm,
      viaSharedMarkerIds: solved.sharedMarkerIds,
    });
  }

  const err = registerRemainingBySharedMarkers(pending, worldMarkers, registered);
  if (err) return { ok: false, message: err };
  return { ok: true, registered };
}

function computeStitchedBounds(
  registered: readonly RegisteredShot[],
  kitBounds?: { readonly widthMm: number; readonly heightMm: number },
): {
  readonly minX: number;
  readonly minY: number;
  readonly widthMm: number;
  readonly heightMm: number;
} {
  if (kitBounds && kitBounds.widthMm > 0 && kitBounds.heightMm > 0) {
    return { minX: 0, minY: 0, widthMm: kitBounds.widthMm, heightMm: kitBounds.heightMm };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const reg of registered) {
    const w = reg.shot.photo.width;
    const h = reg.shot.photo.height;
    const corners: readonly Point2[] = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    for (const c of corners) {
      const p = applyHomography(reg.photoToWorld, c);
      if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    }
  }
  const widthMm = Math.max(10, Math.min(2000, maxX - minX));
  const heightMm = Math.max(10, Math.min(2000, maxY - minY));
  return { minX, minY, widthMm, heightMm };
}

function sampleRgbaBilinear(
  photo: PhotoTraceImage,
  sx: number,
  sy: number,
): readonly [number, number, number] {
  const x0 = Math.max(0, Math.min(photo.width - 2, Math.floor(sx)));
  const y0 = Math.max(0, Math.min(photo.height - 2, Math.floor(sy)));
  const fx = sx - x0;
  const fy = sy - y0;
  const idx00 = (y0 * photo.width + x0) * 4;
  const idx10 = idx00 + 4;
  const idx01 = idx00 + photo.width * 4;
  const idx11 = idx01 + 4;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  const d = photo.data;
  return [
    (d[idx00] ?? 255) * w00 +
      (d[idx10] ?? 255) * w10 +
      (d[idx01] ?? 255) * w01 +
      (d[idx11] ?? 255) * w11,
    (d[idx00 + 1] ?? 255) * w00 +
      (d[idx10 + 1] ?? 255) * w10 +
      (d[idx01 + 1] ?? 255) * w01 +
      (d[idx11 + 1] ?? 255) * w11,
    (d[idx00 + 2] ?? 255) * w00 +
      (d[idx10 + 2] ?? 255) * w10 +
      (d[idx01 + 2] ?? 255) * w01 +
      (d[idx11 + 2] ?? 255) * w11,
  ];
}

function renderStitchedRgba(
  registered: readonly RegisteredShot[],
  minX: number,
  minY: number,
  outW: number,
  outH: number,
  pxPerMm: number,
): PhotoTraceImage {
  const prepared = registered
    .map((reg) => ({ reg, worldToPhoto: invertHomography(reg.photoToWorld) }))
    .filter(
      (entry): entry is { readonly reg: RegisteredShot; readonly worldToPhoto: Homography } =>
        entry.worldToPhoto !== null,
    );
  const out = new Uint8ClampedArray(outW * outH * 4);
  for (let oy = 0; oy < outH; oy += 1) {
    const wy = minY + (oy + 0.5) / pxPerMm;
    for (let ox = 0; ox < outW; ox += 1) {
      const wx = minX + (ox + 0.5) / pxPerMm;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumW = 0;
      for (const { reg, worldToPhoto } of prepared) {
        const pt = applyHomography(worldToPhoto, { x: wx, y: wy });
        const ph = reg.shot.photo;
        if (pt.x < 0.5 || pt.y < 0.5 || pt.x > ph.width - 1.5 || pt.y > ph.height - 1.5) continue;
        const edgeDist = Math.max(
          0.5,
          Math.min(pt.x, ph.width - 1 - pt.x, pt.y, ph.height - 1 - pt.y),
        );
        const weight = edgeDist * edgeDist;
        const [r, g, b] = sampleRgbaBilinear(ph, pt.x, pt.y);
        sumR += r * weight;
        sumG += g * weight;
        sumB += b * weight;
        sumW += weight;
      }
      const di = (oy * outW + ox) * 4;
      if (sumW > 0) {
        out[di] = Math.round(sumR / sumW);
        out[di + 1] = Math.round(sumG / sumW);
        out[di + 2] = Math.round(sumB / sumW);
      } else {
        out[di] = 255;
        out[di + 1] = 255;
        out[di + 2] = 255;
      }
      out[di + 3] = 255;
    }
  }
  return {
    width: outW,
    height: outH,
    data: out,
    label: `Stitched (${String(registered.length)} shots)`,
  };
}

function summarizeStitchedResult(
  registered: readonly RegisteredShot[],
  bounds: { readonly widthMm: number; readonly heightMm: number },
  outW: number,
  image: PhotoTraceImage,
): { readonly result: PhotoTraceStitchResult; readonly message: string } {
  const markerCounts = new Map<number, number>();
  for (const r of registered) {
    for (const id of new Set(r.markers.map((m) => m.id))) {
      markerCounts.set(id, (markerCounts.get(id) ?? 0) + 1);
    }
  }
  const sharedMarkerIds = [...markerCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([id]) => id)
    .sort((a, b) => a - b);
  const residuals = registered.map((r) => r.residualMm);
  const stitchRmsMm = Math.sqrt(
    residuals.reduce((acc, v) => acc + v * v, 0) / Math.max(1, residuals.length),
  );
  const summaries: PhotoTraceStitchedShotSummary[] = registered.map((r) => ({
    id: r.shot.id,
    label: r.shot.label,
    markerIds: r.markers.map((m) => m.id),
    residualMm: r.residualMm,
    viaSharedMarkerIds: r.viaSharedMarkerIds,
  }));
  const pxPerMm = outW / bounds.widthMm;
  return {
    result: {
      image,
      pxPerMm,
      widthMm: bounds.widthMm,
      heightMm: bounds.heightMm,
      shots: summaries,
      sharedMarkerIds,
      stitchRmsMm,
      confidenceMm: scaleConfidenceMm({
        pixelsPerMm: pxPerMm,
        pickErrorPx: 0.75,
        residualRmsPx: stitchRmsMm * pxPerMm,
      }),
    },
    message: `Stitched ${String(registered.length)} shots (${bounds.widthMm.toFixed(1)} × ${bounds.heightMm.toFixed(1)} mm, RMS ${stitchRmsMm.toFixed(2)} mm).`,
  };
}

/**
 * Stitches >= 2 overlapping camera photos sharing fiducial marker IDs (free-tile BFS chaining
 * or known multi-shot kit layout) into a single rectified `1:1` mm image ready for tracing.
 */
export async function stitchPhotosByMarkers(
  shots: readonly PhotoTraceStitchShot[],
  options?: {
    readonly markerSizeMm?: number;
    readonly kitLayout?: FiducialLayout | undefined;
    readonly kitWidthMm?: number | undefined;
    readonly kitHeightMm?: number | undefined;
  },
): Promise<{ readonly result: PhotoTraceStitchResult | null; readonly message: string }> {
  if (shots.length < 2) {
    return { result: null, message: 'Add at least 2 overlapping photos to stitch.' };
  }
  const detected: DetectedShot[] = [];
  for (const shot of shots) {
    const markers = shot.markers ?? (await detectPhotoTraceMarkers(shot.photo));
    if (markers.length === 0) {
      return {
        result: null,
        message: `No DICT_3DA_4X4 markers detected in "${shot.label}".`,
      };
    }
    detected.push({ shot, markers });
  }

  const regOut = registerShotsIntoWorld(detected, {
    markerSizeMm: options?.markerSizeMm ?? 30,
    kitLayout: options?.kitLayout,
  });
  if (!regOut.ok) return { result: null, message: regOut.message };

  const bounds = computeStitchedBounds(
    regOut.registered,
    options?.kitWidthMm && options.kitHeightMm
      ? { widthMm: options.kitWidthMm, heightMm: options.kitHeightMm }
      : undefined,
  );
  const longestMm = Math.max(bounds.widthMm, bounds.heightMm, 1);
  const pxPerMm = Math.max(1, Math.min(MAX_STITCH_PX_PER_MM, MAX_STITCH_SIDE_PX / longestMm));
  const outW = Math.max(8, Math.round(bounds.widthMm * pxPerMm));
  const outH = Math.max(8, Math.round(bounds.heightMm * pxPerMm));
  const image = renderStitchedRgba(
    regOut.registered,
    bounds.minX,
    bounds.minY,
    outW,
    outH,
    pxPerMm,
  );
  return summarizeStitchedResult(regOut.registered, bounds, outW, image);
}
