import { formatLength, type Point2D, type UnitSettings, type Vec2Mm } from '@3da/core';
import type { MeasureOverlayModelUi } from '@3da/ui';
import { buildScreenAngleArcPath, computeLineAngle2D, type MeasuredLine2D } from './measureAngle';

/** What the measure tool has picked: two points, or two lines for angle measurement. */
export type MeasureView =
  | { readonly kind?: 'points' | undefined; readonly a: Vec2Mm; readonly b: Vec2Mm | null }
  | {
      readonly kind: 'lines';
      readonly line1: MeasuredLine2D;
      readonly line2: MeasuredLine2D | null;
    };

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

/** Canvas-pixel model for the 2-point measure overlay (frames design/measure 01, 02). */
export function buildMeasureOverlay(
  view: MeasureView | null,
  hover: Vec2Mm | null,
  project: (p: Vec2Mm) => Point2D,
  units?: UnitSettings,
): MeasureOverlayModel | null {
  if (!view || view.kind === 'lines') return null;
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

/**
 * Canvas-pixel model for Sketch-mode Measure (2-point distance or 2-line angle, design/measure 01, 02, 05).
 */
export function buildSketchMeasureOverlay(
  view: MeasureView | null,
  hover: Vec2Mm | null,
  project: (p: Vec2Mm) => Point2D,
  units?: UnitSettings,
): MeasureOverlayModelUi | null {
  if (!view) return null;
  if (view.kind === 'lines') {
    const a1 = project(view.line1.a);
    const b1 = project(view.line1.b);
    const line1Px = { x1: a1.x, y1: a1.y, x2: b1.x, y2: b1.y };
    if (!view.line2) {
      return {
        kind: 'angle',
        live: true,
        line1Px,
        line2Px: null,
        apexPx: null,
        arcPath: null,
        labelAtPx: null,
        readout: null,
      };
    }
    const a2 = project(view.line2.a);
    const b2 = project(view.line2.b);
    const line2Px = { x1: a2.x, y1: a2.y, x2: b2.x, y2: b2.y };
    const ang = computeLineAngle2D(view.line1, view.line2);
    if (!ang) return null;
    const apexPx = project(ang.apexMm);
    const tip1 = project({ x: ang.apexMm.x + ang.dir1.x * 10, y: ang.apexMm.y + ang.dir1.y * 10 });
    const tip2 = project({ x: ang.apexMm.x + ang.dir2.x * 10, y: ang.apexMm.y + ang.dir2.y * 10 });
    const arcInfo = ang.parallel
      ? null
      : buildScreenAngleArcPath(
          apexPx,
          { x: tip1.x - apexPx.x, y: tip1.y - apexPx.y },
          { x: tip2.x - apexPx.x, y: tip2.y - apexPx.y },
        );
    const acuteText = `${ang.acuteDeg.toFixed(1)}°`;
    const obtuseText = `${ang.obtuseDeg.toFixed(1)}°`;
    return {
      kind: 'angle',
      live: false,
      line1Px,
      line2Px,
      apexPx: ang.parallel ? null : apexPx,
      arcPath: arcInfo?.path ?? null,
      labelAtPx: arcInfo?.labelAt ?? { x: (a1.x + b2.x) / 2, y: (a1.y + b2.y) / 2 },
      readout: { acuteText, obtuseText, parallel: ang.parallel },
    };
  }
  return buildMeasureOverlay(view, hover, project, units);
}
