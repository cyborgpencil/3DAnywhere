import {
  applyHomography,
  applyParallaxScale,
  imageToMm,
  invertHomography,
  undistortPoint,
  type LensProfile,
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
import {
  arcFromThreePoints,
  boundingBox,
  minAreaBox,
  nearestStandardRadius,
  numberMarkers,
  polygonArea,
  polygonPerimeter,
  sampleArc,
  type NumberedMarker,
} from './measureShapes';
import type { MeasureToolId } from './measureTypes';

/** One number produced by a measurement, formatted later in the user's unit. */
export type MeasureMetric = {
  readonly label: string;
  readonly value: number;
  readonly kind: 'length' | 'area' | 'angle' | 'count';
};

/** A polyline or closed loop to draw over the photo, in photo pixels. */
export type MeasurePath = { readonly pts: readonly Point2[]; readonly closed: boolean };

/** A finished measurement: its numbers and the overlay geometry in photo pixels. */
export type MeasureBuild = {
  readonly title: string;
  readonly metrics: readonly MeasureMetric[];
  readonly paths: readonly MeasurePath[];
  /** Optional dashed secondary overlay paths (e.g. axis box or nearest fillet gauge). */
  readonly secondaryPaths?: readonly MeasurePath[] | undefined;
  /** Optional numbered markers drawn over the photo (Count tool). */
  readonly markers?: readonly NumberedMarker[] | undefined;
  /** Photo pixel where the first metric is labelled. */
  readonly anchor: Point2;
};

/** Optional Phase 2 corrections applied when converting picked photo pixels to plane millimetres. */
export type BuildMeasurementOptions = {
  readonly parallaxZMm?: number | undefined;
  readonly cameraHeightMm?: number | undefined;
  readonly photoWidth?: number | undefined;
  readonly photoHeight?: number | undefined;
  readonly lensProfile?: LensProfile | null | undefined;
  readonly noteText?: string | undefined;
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

function buildArea(mm: readonly Point2[], px: readonly Point2[]): MeasureBuild | null {
  if (mm.length < 3 || px.length < 3) return null;
  let sx = 0;
  let sy = 0;
  for (const p of px) {
    sx += p.x;
    sy += p.y;
  }
  return {
    title: 'Area',
    metrics: [
      { label: 'Area', value: polygonArea(mm), kind: 'area' },
      { label: 'Perimeter', value: polygonPerimeter(mm), kind: 'length' },
      { label: 'Vertices', value: mm.length, kind: 'count' },
    ],
    paths: [{ pts: px, closed: true }],
    anchor: { x: sx / px.length, y: sy / px.length },
  };
}

function buildBox(cal: PhotoCalibration, mm: readonly Point2[]): MeasureBuild | null {
  const axis = boundingBox(mm);
  const rot = minAreaBox(mm);
  if (!axis || !rot) return null;
  const rotPx = rot.corners.map((p) => mmToImage(cal, p));
  const axisPx = [
    axis.min,
    { x: axis.max.x, y: axis.min.y },
    axis.max,
    { x: axis.min.x, y: axis.max.y },
  ].map((p) => mmToImage(cal, p));
  return {
    title: 'Bounding box',
    metrics: [
      { label: 'Min box L', value: rot.width, kind: 'length' },
      { label: 'Min box W', value: rot.height, kind: 'length' },
      { label: 'Min box angle', value: rot.angleDegrees, kind: 'angle' },
      { label: 'Axis box W', value: axis.width, kind: 'length' },
      { label: 'Axis box H', value: axis.height, kind: 'length' },
    ],
    paths: [{ pts: rotPx, closed: true }],
    secondaryPaths: [{ pts: axisPx, closed: true }],
    anchor: mmToImage(cal, rot.center),
  };
}

function buildArc(cal: PhotoCalibration, mm: readonly Point2[]): MeasureBuild | null {
  const [a, b, c] = mm;
  if (!a || !b || !c) return null;
  const arc = arcFromThreePoints(a, b, c);
  if (!arc) return null;
  const pts = sampleArc(arc, 24).map((p) => mmToImage(cal, p));
  return {
    title: 'Arc',
    metrics: [
      { label: 'Arc length', value: arc.length, kind: 'length' },
      { label: 'Radius', value: arc.radius, kind: 'length' },
      { label: 'Sweep', value: arc.angleDegrees, kind: 'angle' },
    ],
    paths: [{ pts, closed: false }, ...centerCross(cal, arc)],
    anchor: mmToImage(cal, b),
  };
}

function buildFillet(cal: PhotoCalibration, mm: readonly Point2[]): MeasureBuild | null {
  const [a, b, c] = mm;
  if (!a || !b || !c) return null;
  const arc = arcFromThreePoints(a, b, c);
  if (!arc) return null;
  const gauge = nearestStandardRadius(arc.radius);
  const pts = sampleArc(arc, 24).map((p) => mmToImage(cal, p));
  const gaugeArc = sampleArc({ ...arc, radius: gauge.standard }, 24).map((p) => mmToImage(cal, p));
  return {
    title: 'Fillet',
    metrics: [
      { label: 'Radius', value: arc.radius, kind: 'length' },
      { label: 'Nearest gauge', value: gauge.standard, kind: 'length' },
      { label: 'Deviation', value: Math.abs(gauge.deviation), kind: 'length' },
    ],
    paths: [{ pts, closed: false }, ...centerCross(cal, arc)],
    secondaryPaths: [{ pts: gaugeArc, closed: false }],
    anchor: mmToImage(cal, b),
  };
}

function buildCount(px: readonly Point2[]): MeasureBuild | null {
  const first = px[0];
  if (!first) return null;
  return {
    title: 'Count',
    metrics: [{ label: 'Count', value: px.length, kind: 'count' }],
    paths: [],
    markers: numberMarkers(px),
    anchor: first,
  };
}

function buildNote(px: readonly Point2[]): MeasureBuild | null {
  const [target, labelPt] = px;
  if (!target || !labelPt) return null;
  return {
    title: 'Note',
    metrics: [{ label: 'Callout', value: 1, kind: 'count' }],
    paths: [{ pts: [target, labelPt], closed: false }],
    anchor: labelPt,
  };
}

function toPlanePoints(
  points: readonly Point2[],
  cal: PhotoCalibration,
  opts?: BuildMeasurementOptions,
): readonly Point2[] {
  const lens = opts?.lensProfile ?? null;
  const pxPoints = lens ? points.map((p) => undistortPoint(lens, p)) : points;
  const rawMm = pxPoints.map((p) => imageToMm(cal, p));
  const zOffset = opts?.parallaxZMm ?? 0;
  const camHeight = opts?.cameraHeightMm ?? 300;
  if (zOffset === 0 || !(camHeight > Math.abs(zOffset))) return rawMm;
  const cx = (opts?.photoWidth ?? 0) * 0.5;
  const cy = (opts?.photoHeight ?? 0) * 0.5;
  const centerPx = lens ? undistortPoint(lens, { x: cx, y: cy }) : { x: cx, y: cy };
  const principalMm = imageToMm(cal, centerPx);
  return rawMm.map((p) => applyParallaxScale(p, principalMm, zOffset, camHeight));
}

/**
 * Computes one measurement from its picked photo-pixel points and the photo calibration.
 * Returns `null` when the picks cannot form the shape (for example three collinear circle points).
 */
export function buildMeasurement(
  tool: MeasureToolId,
  points: readonly Point2[],
  cal: PhotoCalibration,
  opts?: BuildMeasurementOptions,
): MeasureBuild | null {
  const mm = toPlanePoints(points, cal, opts);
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
    case 'area':
      return buildArea(mm, points);
    case 'box':
      return buildBox(cal, mm);
    case 'arc':
      return buildArc(cal, mm);
    case 'fillet':
      return buildFillet(cal, mm);
    case 'count':
      return buildCount(points);
    case 'note':
      return buildNote(points);
  }
}
