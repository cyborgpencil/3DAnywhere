import { formatLength, type Point2D, type UnitSettings, type Vec2Mm } from '@3da/core';

/** What the measure tool has picked: the first point, and the second once clicked. */
export type MeasureView = { readonly a: Vec2Mm; readonly b: Vec2Mm | null };

export type MeasureReadout = {
  readonly distance: string;
  readonly dx: string;
  readonly dy: string;
  readonly angle: string;
};

/** Angle of a→b from the sketch X axis in degrees, in (-180, 180]; 0 for coincident points. */
export function measureAngleDeg(a: Vec2Mm, b: Vec2Mm): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return 0;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return deg === -180 ? 180 : deg;
}

/** Distance, ΔX, ΔY (project display unit) and angle text for a measured pair. */
export function measureReadout(a: Vec2Mm, b: Vec2Mm, units?: UnitSettings): MeasureReadout {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const unit = units?.displayUnit ?? 'mm';
  const precision = units?.precision;
  const fmt = (mm: number): string =>
    formatLength(mm, unit, precision === undefined ? undefined : { precision });
  return {
    distance: fmt(Math.hypot(dx, dy)),
    dx: fmt(dx),
    dy: fmt(dy),
    angle: `${measureAngleDeg(a, b).toFixed(1)}°`,
  };
}

export type MeasureOverlayModel = {
  readonly aPx: Point2D;
  readonly bPx: Point2D;
  /** Corner of the ΔX / ΔY legs (b's X, a's Y on the sketch plane), in canvas px. */
  readonly cornerPx: Point2D;
  readonly live: boolean;
  readonly readout: MeasureReadout;
};

/**
 * Canvas-pixel model for the measure overlay (frames design/measure 01, 02, 05).
 * `hover` is the pointer on the sketch plane while waiting for the second click.
 */
export function buildMeasureOverlay(
  view: MeasureView | null,
  hover: Vec2Mm | null,
  project: (p: Vec2Mm) => Point2D,
  units?: UnitSettings,
): MeasureOverlayModel | null {
  if (!view) return null;
  const end = view.b ?? hover;
  if (!end) return null;
  return {
    aPx: project(view.a),
    bPx: project(end),
    cornerPx: project({ x: end.x, y: view.a.y }),
    live: view.b === null,
    readout: measureReadout(view.a, end, units),
  };
}
