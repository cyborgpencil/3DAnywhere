import { describe, expect, it } from 'vitest';
import {
  applyParallaxScale,
  distortPoint,
  fitLensProfile,
  undistortPoint,
  type LensProfile,
} from './lens';
import { applyHomography, solveHomography } from './homography';
import type { Point2 } from './types';

function makeProfile(k1: number, k2: number): LensProfile {
  return {
    id: 'test-cam',
    cameraLabel: 'Test camera',
    width: 1280,
    height: 720,
    fx: 1152,
    fy: 1152,
    cx: 640,
    cy: 360,
    k1,
    k2,
    rmsPx: 0,
    calibratedAt: '2026-12-17T00:00:00.000Z',
  };
}

describe('lens distortion & parallax', () => {
  it('roundtrips distortPoint -> undistortPoint to sub-thousandth pixel accuracy', () => {
    const profile = makeProfile(-0.18, 0.04);
    const pts: readonly Point2[] = [
      { x: 640, y: 360 },
      { x: 240, y: 120 },
      { x: 1120, y: 610 },
      { x: 90, y: 670 },
    ];
    for (const p of pts) {
      const distorted = distortPoint(profile, p);
      const recovered = undistortPoint(profile, distorted);
      expect(Math.hypot(recovered.x - p.x, recovered.y - p.y)).toBeLessThan(1e-4);
    }
  });

  it('fits radial k1/k2 distortion from distorted checkerboard views', () => {
    const truth = makeProfile(-0.16, 0.03);
    const cols = 9;
    const rows = 6;
    const squareMm = 20;
    const obj: Point2[] = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        obj.push({ x: c * squareMm, y: r * squareMm });
      }
    }
    const poses: readonly (readonly [Point2, Point2, Point2, Point2])[] = [
      [
        { x: 200, y: 110 },
        { x: 1050, y: 95 },
        { x: 1080, y: 610 },
        { x: 180, y: 600 },
      ],
      [
        { x: 260, y: 80 },
        { x: 1120, y: 150 },
        { x: 1020, y: 640 },
        { x: 150, y: 550 },
      ],
    ];
    const views = poses.map((quad) => {
      const h = solveHomography(
        [
          { x: 0, y: 0 },
          { x: (cols - 1) * squareMm, y: 0 },
          { x: (cols - 1) * squareMm, y: (rows - 1) * squareMm },
          { x: 0, y: (rows - 1) * squareMm },
        ],
        quad,
      );
      if (!h) throw new Error('degenerate test quad');
      return {
        cols,
        rows,
        squareMm,
        corners: obj.map((p) => distortPoint(truth, applyHomography(h, p))),
      };
    });

    const fitted = fitLensProfile(views, { width: 1280, height: 720 }, 'Rear 1x');
    expect(fitted).not.toBeNull();
    expect(fitted?.k1 ?? 0).toBeCloseTo(-0.16, 2);
    expect(fitted?.rmsPx ?? 99).toBeLessThan(0.5);
  });

  it('scales raised-face measurements toward principal point for parallax Z-offset', () => {
    const center = { x: 100, y: 80 };
    const edge = { x: 200, y: 80 };
    // A 30 mm tall face measured from 300 mm camera height appears 100/90 larger -> scales by 0.9.
    const corrected = applyParallaxScale(edge, center, 30, 300);
    expect(corrected.x).toBeCloseTo(190, 5);
    expect(corrected.y).toBeCloseTo(80, 5);
    expect(applyParallaxScale(edge, center, 0, 300)).toEqual(edge);
  });
});
