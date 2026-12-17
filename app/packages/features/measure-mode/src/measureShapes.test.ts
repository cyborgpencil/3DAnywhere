import { describe, expect, it } from 'vitest';
import type { Point2 } from '../../photo-calibration/src/index';
import {
  FILLET_RADII_MM,
  arcFromThreePoints,
  boundingBox,
  convexHull,
  minAreaBox,
  nearestStandardRadius,
  numberMarkers,
  polygonArea,
  polygonPerimeter,
  sampleArc,
} from './measureShapes';

const onCircle = (cx: number, cy: number, r: number, deg: number): Point2 => ({
  x: cx + r * Math.cos((deg * Math.PI) / 180),
  y: cy + r * Math.sin((deg * Math.PI) / 180),
});

function rotatedRect(w: number, h: number, deg: number, cx = 10, cy = 5): Point2[] {
  const t = (deg * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x = 0, y = 0]) => ({ x: cx + x * c - y * s, y: cy + x * s + y * c }));
}

describe('polygon area and perimeter', () => {
  const rect: Point2[] = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 4 },
    { x: 0, y: 4 },
  ];
  // An L shape (concave): 6 x 6 square with a 3 x 3 corner removed = 27.
  const ell: Point2[] = [
    { x: 0, y: 0 },
    { x: 6, y: 0 },
    { x: 6, y: 3 },
    { x: 3, y: 3 },
    { x: 3, y: 6 },
    { x: 0, y: 6 },
  ];

  it('computes the shoelace area of a rectangle in either winding', () => {
    expect(polygonArea(rect)).toBeCloseTo(40, 12);
    expect(polygonArea([...rect].reverse())).toBeCloseTo(40, 12);
  });

  it('computes the area of a concave polygon', () => {
    expect(polygonArea(ell)).toBeCloseTo(27, 12);
  });

  it('is independent of where the polygon sits', () => {
    const moved = ell.map((p) => ({ x: p.x + 1000, y: p.y - 500 }));
    expect(polygonArea(moved)).toBeCloseTo(27, 6);
  });

  it('returns zero for fewer than three points or collinear points', () => {
    expect(polygonArea([{ x: 1, y: 1 }])).toBe(0);
    expect(
      polygonArea([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ]),
    ).toBe(0);
  });

  it('sums every edge including the closing one for the perimeter', () => {
    expect(polygonPerimeter(rect)).toBeCloseTo(28, 12);
    expect(polygonPerimeter(ell)).toBeCloseTo(24, 12);
    expect(polygonPerimeter([{ x: 0, y: 0 }])).toBe(0);
    expect(
      polygonPerimeter([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
      ]),
    ).toBeCloseTo(10, 12);
  });
});

describe('convex hull', () => {
  it('drops interior and collinear points and winds counter-clockwise', () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 2, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
      { x: 2, y: 2 },
      { x: 1, y: 3 },
    ]);
    expect(hull).toHaveLength(4);
    expect(polygonArea(hull)).toBeCloseTo(16, 12);
  });

  it('keeps one or two points as they are', () => {
    expect(convexHull([{ x: 1, y: 1 }])).toHaveLength(1);
    expect(
      convexHull([
        { x: 1, y: 1 },
        { x: 3, y: 1 },
        { x: 2, y: 1 },
      ]),
    ).toHaveLength(2);
  });
});

describe('bounding boxes', () => {
  it('finds the axis-aligned box of the points', () => {
    const box = boundingBox([
      { x: 2, y: 9 },
      { x: -3, y: 4 },
      { x: 5, y: 1 },
    ]);
    expect(box?.width).toBe(8);
    expect(box?.height).toBe(8);
    expect(box?.min).toEqual({ x: -3, y: 1 });
    expect(box?.max).toEqual({ x: 5, y: 9 });
    expect(boundingBox([])).toBeNull();
  });

  it('recovers a rotated rectangle as the minimum-area box', () => {
    const box = minAreaBox(rotatedRect(40, 20, 30));
    expect(box?.width).toBeCloseTo(40, 9);
    expect(box?.height).toBeCloseTo(20, 9);
    expect(box?.angleDegrees).toBeCloseTo(30, 7);
    expect(box?.center.x).toBeCloseTo(10, 9);
    expect(box?.center.y).toBeCloseTo(5, 9);
    expect(box?.corners).toHaveLength(4);
  });

  it('reports the long side as the width, even when the rectangle is tall', () => {
    const box = minAreaBox(rotatedRect(20, 40, 30));
    expect(box?.width).toBeCloseTo(40, 9);
    expect(box?.height).toBeCloseTo(20, 9);
    expect(box?.angleDegrees).toBeCloseTo(120, 7);
  });

  it('is smaller than the axis-aligned box when the shape is rotated', () => {
    const pts = rotatedRect(40, 20, 30);
    const aabb = boundingBox(pts);
    const rot = minAreaBox(pts);
    expect((aabb?.width ?? 0) * (aabb?.height ?? 0)).toBeGreaterThan(rot?.area ?? Infinity);
    expect(rot?.area).toBeCloseTo(800, 6);
  });

  it('gives angle 0 for an axis-aligned rectangle and ignores interior points', () => {
    const box = minAreaBox([...rotatedRect(30, 10, 0, 0, 0), { x: 1, y: 1 }]);
    expect(box?.angleDegrees).toBeCloseTo(0, 9);
    expect(box?.width).toBeCloseTo(30, 9);
    expect(box?.height).toBeCloseTo(10, 9);
  });

  it('handles two points (a zero-height box) and rejects fewer', () => {
    const box = minAreaBox([
      { x: 0, y: 0 },
      { x: 3, y: 4 },
    ]);
    expect(box?.width).toBeCloseTo(5, 9);
    expect(box?.height).toBeCloseTo(0, 9);
    expect(minAreaBox([{ x: 0, y: 0 }])).toBeNull();
  });
});

describe('arc through three points', () => {
  it('measures a quarter arc: radius, length and angle', () => {
    const arc = arcFromThreePoints(
      onCircle(0, 0, 10, 0),
      onCircle(0, 0, 10, 45),
      onCircle(0, 0, 10, 90),
    );
    expect(arc?.radius).toBeCloseTo(10, 9);
    expect(arc?.angleDegrees).toBeCloseTo(90, 7);
    expect(arc?.length).toBeCloseTo((Math.PI * 10) / 2, 7);
  });

  it('follows the side of the middle point, including a major arc', () => {
    const major = arcFromThreePoints(
      onCircle(5, 5, 8, 0),
      onCircle(5, 5, 8, 200),
      onCircle(5, 5, 8, 90),
    );
    expect(major?.angleDegrees).toBeCloseTo(270, 7);
    expect(major?.length).toBeCloseTo(8 * 1.5 * Math.PI, 7);
    const reversed = arcFromThreePoints(
      onCircle(0, 0, 10, 90),
      onCircle(0, 0, 10, 45),
      onCircle(0, 0, 10, 0),
    );
    expect(reversed?.angleDegrees).toBeCloseTo(90, 7);
  });

  it('is null for collinear points', () => {
    expect(arcFromThreePoints({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
  });

  it('samples points that stay on the circle and hit both ends', () => {
    const a = onCircle(0, 0, 10, 10);
    const c = onCircle(0, 0, 10, 100);
    const arc = arcFromThreePoints(a, onCircle(0, 0, 10, 50), c);
    const pts = arc ? sampleArc(arc, 12) : [];
    expect(pts).toHaveLength(13);
    expect(pts[0]?.x).toBeCloseTo(a.x, 9);
    expect(pts[12]?.y).toBeCloseTo(c.y, 9);
    for (const p of pts) expect(Math.hypot(p.x, p.y)).toBeCloseTo(10, 9);
  });
});

describe('fillet radius matching', () => {
  it('lists the standard radii in ascending order', () => {
    expect(FILLET_RADII_MM).toEqual([0.5, 0.8, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25]);
  });

  it('finds the nearest standard radius and the signed deviation', () => {
    const near = nearestStandardRadius(3.2);
    expect(near.standard).toBe(3);
    expect(near.deviation).toBeCloseTo(0.2, 12);
    const under = nearestStandardRadius(9.4);
    expect(under.standard).toBe(10);
    expect(under.deviation).toBeCloseTo(-0.6, 12);
  });

  it('clamps outside the list and prefers the smaller radius on a tie', () => {
    expect(nearestStandardRadius(0.1).standard).toBe(0.5);
    expect(nearestStandardRadius(40).standard).toBe(25);
    expect(nearestStandardRadius(40).deviation).toBeCloseTo(15, 12);
    expect(nearestStandardRadius(7).standard).toBe(6);
  });

  it('accepts a custom list', () => {
    expect(nearestStandardRadius(7, [5, 9]).standard).toBe(5);
  });
});

describe('count markers', () => {
  it('numbers the points from 1 in pick order', () => {
    const marks = numberMarkers([
      { x: 5, y: 5 },
      { x: 9, y: 1 },
      { x: 2, y: 8 },
    ]);
    expect(marks.map((m) => m.text)).toEqual(['1', '2', '3']);
    expect(marks[1]?.pt).toEqual({ x: 9, y: 1 });
    expect(numberMarkers([])).toEqual([]);
  });
});
