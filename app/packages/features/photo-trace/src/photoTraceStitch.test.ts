import { describe, expect, it } from 'vitest';
import { applyHomography, solveHomography, type Point2 } from '../../photo-calibration/src/index';
import { renderMarkers } from '../../photo-calibration/src/testRaster';
import { BUILT_IN_CALIBRATION_KITS, buildFiducialLayoutForKit } from './photoTraceCalibrationKits';
import { extractPhotoTraceContours } from './photoTraceContours';
import { stitchPhotosByMarkers } from './photoTraceStitch';
import { DEFAULT_PHOTO_TRACE_PARAMS, type PhotoTraceImage } from './photoTraceTypes';

function renderWorldSubShot(
  matW: number,
  matH: number,
  shotW: number,
  shotH: number,
  worldBounds: readonly [Point2, Point2, Point2, Point2],
  label: string,
  layoutMarkers: readonly {
    readonly id: number;
    readonly cornersMm: readonly [Point2, Point2, Point2, Point2];
  }[],
): PhotoTraceImage {
  const shotQuad: Point2[] = [
    { x: 0, y: 0 },
    { x: shotW, y: 0 },
    { x: shotW, y: shotH },
    { x: 0, y: shotH },
  ];
  const worldToPhoto = solveHomography([...worldBounds], shotQuad);
  const photoToWorld = solveHomography(shotQuad, [...worldBounds]);
  if (!worldToPhoto || !photoToWorld) throw new Error('homography failed');

  const visibleMarkers = layoutMarkers
    .map((m) => ({
      id: m.id,
      corners: [
        applyHomography(worldToPhoto, m.cornersMm[0]),
        applyHomography(worldToPhoto, m.cornersMm[1]),
        applyHomography(worldToPhoto, m.cornersMm[2]),
        applyHomography(worldToPhoto, m.cornersMm[3]),
      ] as const,
    }))
    .filter((m) =>
      m.corners.every((p) => p.x >= 8 && p.x <= shotW - 8 && p.y >= 8 && p.y <= shotH - 8),
    );

  const gray = renderMarkers({
    width: shotW,
    height: shotH,
    background: 242,
    markers: visibleMarkers,
  });

  // Render a 280 x 80 mm dark bracket spanning [40..320] x [60..140] with two Ø 20 mm holes at x=80 and x=280.
  for (let y = 0; y < shotH; y += 1) {
    for (let x = 0; x < shotW; x += 1) {
      const w = applyHomography(photoToWorld, { x: x + 0.5, y: y + 0.5 });
      const inBar = w.x >= 40 && w.x <= 320 && w.y >= 60 && w.y <= 140;
      const inHoleL = Math.hypot(w.x - 80, w.y - 100) <= 10;
      const inHoleR = Math.hypot(w.x - 280, w.y - 100) <= 10;
      if (inBar && !inHoleL && !inHoleR && w.x >= 0 && w.x <= matW && w.y >= 0 && w.y <= matH) {
        gray.data[y * shotW + x] = 35;
      }
    }
  }

  const rgba = new Uint8ClampedArray(shotW * shotH * 4);
  for (let i = 0; i < shotW * shotH; i += 1) {
    const v = gray.data[i] ?? 242;
    rgba[i * 4] = v;
    rgba[i * 4 + 1] = v;
    rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  return { width: shotW, height: shotH, data: rgba, label };
}

describe('photoTraceStitch multi-shot fiducial stitching', () => {
  it('stitches 2 overlapping shots of a 280x80mm bracket with two Ø20mm holes within <1.0mm and fits CAD circles', async () => {
    const matKit = BUILT_IN_CALIBRATION_KITS.find((k) => k.kind === 'multi-shot-grid');
    if (!matKit) throw new Error('missing stitch mat built-in');
    const info = buildFiducialLayoutForKit(matKit);

    // Shot 1 covers left half [0..225] mm (tags 0,1,3,4), Shot 2 covers right half [135..360] mm (tags 1,2,4,5).
    const shot1 = renderWorldSubShot(
      info.widthMm,
      info.heightMm,
      720,
      640,
      [
        { x: -10, y: -10 },
        { x: 225, y: -6 },
        { x: 228, y: 210 },
        { x: -8, y: 208 },
      ],
      'shot-left.png',
      info.layout.markers,
    );
    const shot2 = renderWorldSubShot(
      info.widthMm,
      info.heightMm,
      720,
      640,
      [
        { x: 132, y: -8 },
        { x: 370, y: -10 },
        { x: 368, y: 208 },
        { x: 134, y: 210 },
      ],
      'shot-right.png',
      info.layout.markers,
    );

    const stitched = await stitchPhotosByMarkers(
      [
        { id: 's1', label: 'shot-left.png', photo: shot1 },
        { id: 's2', label: 'shot-right.png', photo: shot2 },
      ],
      {
        markerSizeMm: matKit.markerSizeMm,
        kitLayout: info.layout,
        kitWidthMm: info.widthMm,
        kitHeightMm: info.heightMm,
      },
    );
    expect(stitched.result).not.toBeNull();
    if (!stitched.result) return;
    expect(stitched.result.sharedMarkerIds).toEqual([1, 4]);
    expect(stitched.result.stitchRmsMm).toBeLessThan(1.0);
    expect(stitched.result.widthMm).toBe(360);

    const trace = extractPhotoTraceContours(
      stitched.result.image,
      stitched.result.pxPerMm,
      stitched.result.widthMm,
      stitched.result.heightMm,
      {
        ...DEFAULT_PHOTO_TRACE_PARAMS,
        contourMode: 'all',
        curveFitMode: 'cad',
        ignoreSpecksPx: 20,
      },
    );

    // Filter to the 280 x 80 mm bracket outer box and two Ø 20 mm holes (tags sit along margins y<45 or y>155).
    const bigSpan = trace.paths.find((p) => {
      const xs = p.pointsMm.map((pt) => pt.x);
      return Math.max(...xs) - Math.min(...xs) > 220;
    });
    expect(bigSpan).toBeDefined();
    const xs = bigSpan?.pointsMm.map((pt) => pt.x) ?? [];
    const ys = bigSpan?.pointsMm.map((pt) => pt.y) ?? [];
    expect(Math.abs(Math.max(...xs) - Math.min(...xs) - 280)).toBeLessThan(1.0);
    expect(Math.abs(Math.max(...ys) - Math.min(...ys) - 80)).toBeLessThan(1.0);

    const holeCircles = trace.primitives.filter(
      (pr): pr is Extract<typeof pr, { kind: 'circle' }> =>
        pr.kind === 'circle' && pr.pathKind === 'inside' && pr.radiusMm > 7 && pr.radiusMm < 13,
    );
    expect(holeCircles.length).toBe(2);
    const holeXs = holeCircles.map((h) => h.center.x).sort((a, b) => a - b);
    expect(Math.abs((holeXs[1] ?? 0) - (holeXs[0] ?? 0) - 200)).toBeLessThan(1.0);
  });

  it('rejects disjoint shots that do not share any fiducial marker ID', async () => {
    const emptyGray = new Uint8ClampedArray(120 * 120 * 4).fill(240);
    const noMarkers: PhotoTraceImage = {
      width: 120,
      height: 120,
      data: emptyGray,
      label: 'blank.png',
    };
    const matKit = BUILT_IN_CALIBRATION_KITS.find((k) => k.kind === 'multi-shot-grid');
    if (!matKit) throw new Error('missing stitch mat built-in');
    const info = buildFiducialLayoutForKit(matKit);
    const shot1 = renderWorldSubShot(
      info.widthMm,
      info.heightMm,
      400,
      400,
      [
        { x: 0, y: 0 },
        { x: 180, y: 0 },
        { x: 180, y: 200 },
        { x: 0, y: 200 },
      ],
      'left.png',
      info.layout.markers,
    );
    const res = await stitchPhotosByMarkers([
      { id: 's1', label: 'left.png', photo: shot1 },
      { id: 's2', label: 'blank.png', photo: noMarkers },
    ]);
    expect(res.result).toBeNull();
    expect(res.message).toContain('No DICT_3DA_4X4 markers');
  });
});
