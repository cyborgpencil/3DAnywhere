import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  solveHomography,
  type Homography,
  type PhotoCalibration,
  type Point2,
} from '../../photo-calibration/src/index';
import { buildMeasurement, mmToImage } from './measureEngine';

const scaleCal: PhotoCalibration = {
  kind: 'two-point',
  mmPerPx: 0.25,
  imageToPlane: null,
  confidenceMm: 0.3,
  label: '0.2500 mm/px',
};

function circlePx(cx: number, cy: number, rPx: number, degs: readonly number[]): Point2[] {
  return degs.map((d) => ({
    x: cx + rPx * Math.cos((d * Math.PI) / 180),
    y: cy + rPx * Math.sin((d * Math.PI) / 180),
  }));
}

function metric(label: string, build: ReturnType<typeof buildMeasurement>): number {
  const found = build?.metrics.find((m) => m.label === label);
  if (!found) throw new Error(`missing metric ${label}`);
  return found.value;
}

describe('buildMeasurement with a pure scale', () => {
  it('measures distance with dX and dY', () => {
    const b = buildMeasurement(
      'p2p',
      [
        { x: 0, y: 0 },
        { x: 160, y: 40 },
      ],
      scaleCal,
    );
    expect(metric('Distance', b)).toBeCloseTo(Math.hypot(40, 10), 9);
    expect(metric('dX', b)).toBeCloseTo(40, 9);
    expect(metric('dY', b)).toBeCloseTo(10, 9);
  });

  it('sums polyline segments', () => {
    const b = buildMeasurement(
      'polyline',
      [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 80 },
      ],
      scaleCal,
    );
    expect(metric('Length', b)).toBeCloseTo(30, 9);
    expect(metric('Segments', b)).toBe(2);
  });

  it('measures a 6.6 mm hole from three edge points', () => {
    const b = buildMeasurement('circle', circlePx(200, 200, 13.2, [10, 130, 250]), scaleCal);
    expect(metric('Diameter', b)).toBeCloseTo(6.6, 6);
    expect(metric('Radius', b)).toBeCloseTo(3.3, 6);
    expect(b?.paths.length).toBeGreaterThan(1);
  });

  it('returns null for collinear circle points', () => {
    expect(
      buildMeasurement(
        'circle',
        [
          { x: 0, y: 0 },
          { x: 5, y: 5 },
          { x: 10, y: 10 },
        ],
        scaleCal,
      ),
    ).toBeNull();
  });

  it('measures hole-to-hole center distance and both diameters', () => {
    const picks = [
      ...circlePx(100, 100, 12, [0, 120, 240]),
      ...circlePx(212, 100, 16, [20, 140, 260]),
    ];
    const b = buildMeasurement('hole2hole', picks, scaleCal);
    expect(metric('Center distance', b)).toBeCloseTo(28, 6);
    expect(metric('Hole 1 dia', b)).toBeCloseTo(6, 6);
    expect(metric('Hole 2 dia', b)).toBeCloseTo(8, 6);
  });

  it('fits a 4-hole 50 mm bolt circle', () => {
    const picks = [0, 90, 180, 270].flatMap((d) => {
      const c = circlePx(300, 300, 100, [d])[0];
      return circlePx(c?.x ?? 0, c?.y ?? 0, 10, [0, 120, 240]);
    });
    const b = buildMeasurement('bolt', picks, scaleCal);
    expect(metric('Bolt circle dia', b)).toBeCloseTo(50, 6);
    expect(metric('Holes', b)).toBe(4);
    expect(metric('Pitch angle', b)).toBe(90);
    expect(metric('Hole dia', b)).toBeCloseTo(5, 6);
  });

  it('measures a right angle at the vertex', () => {
    const b = buildMeasurement(
      'angle',
      [
        { x: 10, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 10 },
      ],
      scaleCal,
    );
    expect(metric('Angle', b)).toBeCloseTo(90, 9);
  });
});

describe('buildMeasurement with a perspective calibration', () => {
  // A square of 100 mm seen as a skewed quad in the photo.
  const quad: Point2[] = [
    { x: 120, y: 80 },
    { x: 520, y: 110 },
    { x: 560, y: 470 },
    { x: 90, y: 430 },
  ];
  const plane: Point2[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ];
  const h = solveHomography(quad, plane) as Homography;
  const cal: PhotoCalibration = {
    kind: 'fiducial',
    mmPerPx: 0.25,
    imageToPlane: h,
    confidenceMm: 0.2,
    label: 'sheet',
  };

  it('recovers the true side length through the homography', () => {
    const b = buildMeasurement('p2p', [quad[0] as Point2, quad[1] as Point2], cal);
    expect(metric('Distance', b)).toBeCloseTo(100, 6);
  });

  it('round-trips mm to image pixels', () => {
    const px = mmToImage(cal, { x: 50, y: 50 });
    const back = applyHomography(h, px);
    expect(back.x).toBeCloseTo(50, 6);
    expect(back.y).toBeCloseTo(50, 6);
  });

  it('draws a hole as a closed loop of mapped samples', () => {
    const center = mmToImage(cal, { x: 50, y: 50 });
    const edge = [0, 120, 240].map((d) =>
      mmToImage(cal, {
        x: 50 + 10 * Math.cos((d * Math.PI) / 180),
        y: 50 + 10 * Math.sin((d * Math.PI) / 180),
      }),
    );
    const b = buildMeasurement('circle', edge, cal);
    expect(metric('Diameter', b)).toBeCloseTo(20, 5);
    expect(b?.paths[0]?.closed).toBe(true);
    expect(b?.anchor.x).toBeCloseTo(center.x, 4);
  });
});

describe('Phase 2 shapes, parallax and lens corrections', () => {
  it('computes area, box, arc, fillet, count and note measurements', () => {
    const area = buildMeasurement(
      'area',
      [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 200 },
        { x: 0, y: 200 },
      ],
      scaleCal,
    );
    expect(metric('Area', area)).toBeCloseTo(5000, 6);
    expect(metric('Perimeter', area)).toBeCloseTo(300, 6);

    const box = buildMeasurement(
      'box',
      [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 200 },
      ],
      scaleCal,
    );
    expect(metric('Min box L', box)).toBeCloseTo(100, 6);
    expect(metric('Min box W', box)).toBeCloseTo(50, 6);

    const arc = buildMeasurement(
      'arc',
      [
        { x: 240, y: 200 },
        { x: 200, y: 160 },
        { x: 160, y: 200 },
      ],
      scaleCal,
    );
    expect(metric('Radius', arc)).toBeCloseTo(10, 6);
    expect(metric('Sweep', arc)).toBeCloseTo(180, 4);

    const fillet = buildMeasurement(
      'fillet',
      [
        { x: 216.2, y: 200 },
        { x: 200, y: 183.8 },
        { x: 183.8, y: 200 },
      ],
      scaleCal,
    );
    expect(metric('Nearest gauge', fillet)).toBe(4);

    const count = buildMeasurement(
      'count',
      [
        { x: 10, y: 10 },
        { x: 20, y: 20 },
        { x: 30, y: 30 },
      ],
      scaleCal,
    );
    expect(metric('Count', count)).toBe(3);
    expect(count?.markers).toHaveLength(3);

    const note = buildMeasurement(
      'note',
      [
        { x: 10, y: 10 },
        { x: 50, y: 50 },
      ],
      scaleCal,
      { noteText: 'Mount tab' },
    );
    expect(note?.title).toBe('Note');
    expect(note?.paths).toHaveLength(1);
  });

  it('applies parallax Z-offset compensation relative to photo center', () => {
    const raw = buildMeasurement(
      'p2p',
      [
        { x: 100, y: 300 },
        { x: 500, y: 300 },
      ],
      scaleCal,
    );
    const shifted = buildMeasurement(
      'p2p',
      [
        { x: 100, y: 300 },
        { x: 500, y: 300 },
      ],
      scaleCal,
      { parallaxZMm: 30, cameraHeightMm: 300, photoWidth: 800, photoHeight: 600 },
    );
    expect(metric('Distance', raw)).toBeCloseTo(100, 6);
    expect(metric('Distance', shifted)).toBeCloseTo(90, 6);
  });
});
