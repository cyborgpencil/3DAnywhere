import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  buildFiducialSheet,
  invertHomography,
  solveHomography,
  type Point2,
} from '../../photo-calibration/src/index';
import { renderMarkers } from '../../photo-calibration/src/testRaster';
import {
  buildCalibrationSheetSvg,
  calibrateFromFiducialMarkers,
  calibrateFromManualQuad,
  calibrateFromScaleBar,
  rectifyPhotoToMm,
} from './photoTraceCalibrate';
import { extractPhotoTraceContours } from './photoTraceContours';
import { DEFAULT_PHOTO_TRACE_PARAMS, type PhotoTraceImage } from './photoTraceTypes';

function grayToPhoto(
  width: number,
  height: number,
  gray: Uint8Array | Uint8ClampedArray,
  label: string,
): PhotoTraceImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const v = gray[i] ?? 255;
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  return { width, height, data, label };
}

describe('photoTraceCalibrate', () => {
  it('detects 4 perspective-warped DICT_3DA_4X4 corner markers and measures a 100x50mm gauge within <0.5mm', async () => {
    const sheet = buildFiducialSheet({ paper: 'a4' });
    const imgW = 900;
    const imgH = 1200;

    // Perspective mapping from A4 sheet mm (210 x 297) into an angled 900x1200 photo.
    const sheetQuad: Point2[] = [
      { x: 0, y: 0 },
      { x: 210, y: 0 },
      { x: 210, y: 297 },
      { x: 0, y: 297 },
    ];
    const photoQuad: Point2[] = [
      { x: 110, y: 90 },
      { x: 780, y: 130 },
      { x: 820, y: 1090 },
      { x: 80, y: 1050 },
    ];
    const planeToPhoto = solveHomography(sheetQuad, photoQuad);
    if (!planeToPhoto) throw new Error('failed to build test homography');

    const rasterMarkers = sheet.layout.markers.map((m) => ({
      id: m.id,
      corners: [
        applyHomography(planeToPhoto, m.cornersMm[0]),
        applyHomography(planeToPhoto, m.cornersMm[1]),
        applyHomography(planeToPhoto, m.cornersMm[2]),
        applyHomography(planeToPhoto, m.cornersMm[3]),
      ] as const,
    }));

    const grayImg = renderMarkers({
      width: imgW,
      height: imgH,
      background: 240,
      markers: rasterMarkers,
    });

    // Stamp a dark 100 x 50 mm gauge inside the middle of the A4 sheet (x=55..155, y=120..170 mm).
    const photoToPlane = invertHomography(planeToPhoto);
    if (!photoToPlane) throw new Error('failed to invert test homography');
    for (let y = 0; y < imgH; y += 1) {
      for (let x = 0; x < imgW; x += 1) {
        const mm = applyHomography(photoToPlane, { x: x + 0.5, y: y + 0.5 });
        if (mm.x >= 55 && mm.x <= 155 && mm.y >= 120 && mm.y <= 170) {
          grayImg.data[y * imgW + x] = 35;
        }
      }
    }

    const photo = grayToPhoto(imgW, imgH, grayImg.data, 'fiducial-shot.png');
    const res = await calibrateFromFiducialMarkers(photo, 'a4');
    if (!res.calibration) throw new Error('missing fiducial calibration');
    expect(res.calibration.detectedMarkers.length).toBe(4);
    expect(res.calibration.residualRmsPx).toBeLessThan(2.0);

    const rectified = rectifyPhotoToMm(photo, res.calibration);
    const trace = extractPhotoTraceContours(
      rectified.image,
      rectified.pxPerMm,
      rectified.widthMm,
      rectified.heightMm,
      {
        ...DEFAULT_PHOTO_TRACE_PARAMS,
        contourMode: 'outside',
        ignoreSpecksPx: 25,
        simplifyMm: 0.2,
      },
    );

    // Filter out the corner markers (30x30 mm near sheet margins) and check the 100x50 mm gauge.
    const gauge = trace.paths.find((p) => {
      const xs = p.pointsMm.map((pt) => pt.x);
      const ys = p.pointsMm.map((pt) => pt.y);
      return Math.max(...xs) - Math.min(...xs) > 70 && Math.max(...ys) - Math.min(...ys) > 35;
    });
    expect(gauge).toBeDefined();
    const gXs = gauge?.pointsMm.map((pt) => pt.x) ?? [];
    const gYs = gauge?.pointsMm.map((pt) => pt.y) ?? [];
    const wMm = Math.max(...gXs) - Math.min(...gXs);
    const hMm = Math.max(...gYs) - Math.min(...gYs);
    expect(Math.abs(wMm - 100)).toBeLessThan(0.5);
    expect(Math.abs(hMm - 50)).toBeLessThan(0.5);
  });

  it('calibrates and rectifies via 4 manual corners within <0.5mm', () => {
    const w = 1000;
    const h = 800;
    const sheetQuad: Point2[] = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 150 },
      { x: 0, y: 150 },
    ];
    const photoQuad: [Point2, Point2, Point2, Point2] = [
      { x: 120, y: 80 },
      { x: 880, y: 110 },
      { x: 900, y: 710 },
      { x: 90, y: 680 },
    ];
    const planeToPhoto = solveHomography(sheetQuad, photoQuad);
    const photoToPlane = planeToPhoto ? invertHomography(planeToPhoto) : null;
    if (!photoToPlane) throw new Error('homography fail');

    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const mm = applyHomography(photoToPlane, { x: x + 0.5, y: y + 0.5 });
        const inPart = mm.x >= 50 && mm.x <= 150 && mm.y >= 50 && mm.y <= 100;
        const v = inPart ? 30 : 235;
        const o = (y * w + x) * 4;
        data[o] = v;
        data[o + 1] = v;
        data[o + 2] = v;
        data[o + 3] = 255;
      }
    }

    const cal = calibrateFromManualQuad(photoQuad, 200, 150);
    expect(cal).not.toBeNull();
    if (!cal) throw new Error('missing manual quad calibration');
    const rectified = rectifyPhotoToMm({ width: w, height: h, data, label: 'quad.png' }, cal);
    const trace = extractPhotoTraceContours(
      rectified.image,
      rectified.pxPerMm,
      rectified.widthMm,
      rectified.heightMm,
      { ...DEFAULT_PHOTO_TRACE_PARAMS, contourMode: 'outside', simplifyMm: 0.2 },
    );

    expect(trace.outsideCount).toBe(1);
    expect(Math.abs(trace.spanWidthMm - 100)).toBeLessThan(0.5);
    expect(Math.abs(trace.spanHeightMm - 50)).toBeLessThan(0.5);
  });

  it('computes scale-bar calibration and generates A4/Letter calibration sheets', () => {
    const cal = calibrateFromScaleBar({ x: 100, y: 200 }, { x: 500, y: 200 }, 100, 800, 600);
    expect(cal).not.toBeNull();
    expect(cal?.mmPerPx).toBeCloseTo(0.25, 6);
    expect(cal?.widthMm).toBeCloseTo(200, 4);

    const sheet = buildCalibrationSheetSvg('letter');
    expect(sheet.filename).toBe('3da-photo-trace-sheet-letter.svg');
    expect(sheet.svg).toContain('215.9mm');
  });
});
