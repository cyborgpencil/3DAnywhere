import {
  applyHomography,
  imageToMm,
  invertHomography,
  type PhotoCalibration,
  type Point2,
} from '../../photo-calibration/src/index';
import {
  angleDegrees,
  boltCircle,
  circleFromThreePoints,
  deltas,
  distance,
  polylineLength,
  type Circle2,
} from './measureMath';
import type { MeasureToolId } from './measureTypes';

/** One number produced by a measurement, formatted later in the user's unit. */
export type MeasureMetric = {
  readonly label: string;
  readonly value: number;
  readonly kind: 'length' | 'angle' | 'count';
};

/** A polyline or closed loop to draw over the photo, in photo pixels. */
export type MeasurePath = { readonly pts: readonly Point2[]; readonly closed: boolean };

/** A finished measurement: its numbers and the overlay geometry in photo pixels. */
export type MeasureBuild = {
  readonly title: string;
  readonly metrics: readonly MeasureMetric[];
  readonly paths: readonly MeasurePath[];
  /** Photo pixel where the first metric is labelled. */
  readonly anchor: Point2;
};

const CIRCLE_SAMPLES = 48;

/** Maps a point on the measured plane (mm) back to photo pixels. */
export function mmToImage(cal: PhotoCalibration, p: Point2): Point2 {
  if (!cal.imageToPlane) return { x: p.x / cal.mmPerPx, y: p.y / cal.mmPerPx };
  const inv = invertHomography(cal.imageToPlane);
  return inv ? applyHomography(inv, p) : { x: Number.NaN, y: Number.NaN };
}

function samplePlaneCircle(cal: PhotoCalibration, c: Circle2): readonly Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i < CIRCLE_SAMPLES; i += 1) {
    const t = (i / CIRCLE_SAMPLES) * Math.PI * 2;
    out.push(
      mmToImage(cal, {
        x: c.center.x + Math.cos(t) * c.radius,
        y: c.center.y + Math.sin(t) * c.radius,
      }),
    );
  }
  return out;
}

function centerCross(cal: PhotoCalibration, c: Circle2): readonly MeasurePath[] {
  const arm = Math.max(c.radius * 0.25, 1e-6);
  return [
    {
      pts: [
        mmToImage(cal, { x: c.center.x - arm, y: c.center.y }),
        mmToImage(cal, { x: c.center.x + arm, y: c.center.y }),
      ],
      closed: false,
    },
    {
      pts: [
        mmToImage(cal, { x: c.center.x, y: c.center.y - arm }),
        mmToImage(cal, { x: c.center.x, y: c.center.y + arm }),
      ],
      closed: false,
    },
  ];
}

function midpoint(a: Point2, b: Point2): Point2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function holes(mm: readonly Point2[]): readonly Circle2[] | null {
  const out: Circle2[] = [];
  for (let i = 0; i + 2 < mm.length; i += 3) {
    const a = mm[i];
    const b = mm[i + 1];
    const c = mm[i + 2];
    if (!a || !b || !c) return null;
    const circle = circleFromThreePoints(a, b, c);
    if (!circle) return null;
    out.push(circle);
  }
  return out;
}

function buildDistance(mm: readonly Point2[], px: readonly Point2[]): MeasureBuild | null {
  const [a, b] = mm;
  const [pa, pb] = px;
  if (!a || !b || !pa || !pb) return null;
  const d = deltas(a, b);
  return {
    title: 'Distance',
    metrics: [
      { label: 'Distance', value: distance(a, b), kind: 'length' },
      { label: 'dX', value: d.dx, kind: 'length' },
      { label: 'dY', value: d.dy, kind: 'length' },
    ],
    paths: [{ pts: [pa, pb], closed: false }],
    anchor: midpoint(pa, pb),
  };
}

function buildCircle(
  cal: PhotoCalibration,
  mm: readonly Point2[],
  px: readonly Point2[],
): MeasureBuild | null {
  const list = holes(mm);
  const hole = list?.[0];
  const anchor = px[0];
  if (!hole || !anchor) return null;
  return {
    title: 'Circle',
    metrics: [
      { label: 'Diameter', value: hole.radius * 2, kind: 'length' },
      { label: 'Radius', value: hole.radius, kind: 'length' },
      { label: 'Center X', value: hole.center.x, kind: 'length' },
      { label: 'Center Y', value: hole.center.y, kind: 'length' },
    ],
    paths: [{ pts: samplePlaneCircle(cal, hole), closed: true }, ...centerCross(cal, hole)],
    anchor: mmToImage(cal, hole.center),
  };
}

function buildHoleToHole(cal: PhotoCalibration, mm: readonly Point2[]): MeasureBuild | null {
  const list = holes(mm);
  const [h1, h2] = list ?? [];
  if (!h1 || !h2) return null;
  const p1 = mmToImage(cal, h1.center);
  const p2 = mmToImage(cal, h2.center);
  return {
    title: 'Hole to hole',
    metrics: [
      { label: 'Center distance', value: distance(h1.center, h2.center), kind: 'length' },
      { label: 'Hole 1 dia', value: h1.radius * 2, kind: 'length' },
      { label: 'Hole 2 dia', value: h2.radius * 2, kind: 'length' },
    ],
    paths: [
      { pts: samplePlaneCircle(cal, h1), closed: true },
      { pts: samplePlaneCircle(cal, h2), closed: true },
      { pts: [p1, p2], closed: false },
    ],
    anchor: midpoint(p1, p2),
  };
}

function buildBolt(cal: PhotoCalibration, mm: readonly Point2[]): MeasureBuild | null {
  const list = holes(mm);
  if (!list || list.length < 3) return null;
  const bolt = boltCircle(list.map((h) => h.center));
  if (!bolt) return null;
  const meanDia = (list.reduce((sum, h) => sum + h.radius, 0) / list.length) * 2;
  return {
    title: 'Bolt circle',
    metrics: [
      { label: 'Bolt circle dia', value: bolt.diameter, kind: 'length' },
      { label: 'Holes', value: bolt.holeCount, kind: 'count' },
      { label: 'Pitch angle', value: bolt.pitchDegrees, kind: 'angle' },
      { label: 'Hole dia', value: meanDia, kind: 'length' },
    ],
    paths: [
      ...list.map((h) => ({ pts: samplePlaneCircle(cal, h), closed: true })),
      {
        pts: samplePlaneCircle(cal, { center: bolt.center, radius: bolt.diameter / 2 }),
        closed: true,
      },
    ],
    anchor: mmToImage(cal, bolt.center),
  };
}

/**
 * Computes one measurement from its picked photo-pixel points and the photo calibration.
 * Returns `null` when the picks cannot form the shape (for example three collinear circle points).
 */
export function buildMeasurement(
  tool: MeasureToolId,
  points: readonly Point2[],
  cal: PhotoCalibration,
): MeasureBuild | null {
  const mm = points.map((p) => imageToMm(cal, p));
  switch (tool) {
    case 'p2p':
      return buildDistance(mm, points);
    case 'polyline': {
      const last = points[points.length - 1];
      if (mm.length < 2 || !last) return null;
      return {
        title: 'Polyline',
        metrics: [
          { label: 'Length', value: polylineLength(mm), kind: 'length' },
          { label: 'Segments', value: mm.length - 1, kind: 'count' },
        ],
        paths: [{ pts: points, closed: false }],
        anchor: last,
      };
    }
    case 'circle':
      return buildCircle(cal, mm, points);
    case 'hole2hole':
      return buildHoleToHole(cal, mm);
    case 'bolt':
      return buildBolt(cal, mm);
    case 'angle': {
      const [a, v, b] = mm;
      const [pa, pv, pb] = points;
      if (!a || !v || !b || !pa || !pv || !pb) return null;
      return {
        title: 'Angle',
        metrics: [{ label: 'Angle', value: angleDegrees(a, v, b), kind: 'angle' }],
        paths: [{ pts: [pa, pv, pb], closed: false }],
        anchor: pv,
      };
    }
  }
}
