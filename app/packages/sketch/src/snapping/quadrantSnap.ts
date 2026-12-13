import type { SnapCrossSection2D, SnapResult } from '@3da/core';
import type { ThreePointArcGeometry } from '../geometry/arcMath';
import { roundCoordMm } from '../geometry/primitives';

export type QuadrantSketchGeom = {
  readonly circles: readonly {
    readonly id: string;
    readonly center: { readonly x: number; readonly y: number };
    readonly radius: number;
  }[];
  readonly arcs: readonly { readonly id: string; readonly geom: ThreePointArcGeometry }[];
  readonly ellipses: readonly {
    readonly id: string;
    readonly center: { readonly x: number; readonly y: number };
    readonly majorRadiusMm: number;
    readonly minorRadiusMm: number;
    readonly angleDeg: number;
  }[];
};

const QUADRANT_OFFSETS: readonly {
  readonly dir: 'top' | 'right' | 'bottom' | 'left';
  readonly suffix: 'Top' | 'Right' | 'Bottom' | 'Left';
  readonly dx: number;
  readonly dy: number;
  readonly angleRad: number;
}[] = [
  { dir: 'top', suffix: 'Top', dx: 0, dy: 1, angleRad: Math.PI / 2 },
  { dir: 'right', suffix: 'Right', dx: 1, dy: 0, angleRad: 0 },
  { dir: 'bottom', suffix: 'Bottom', dx: 0, dy: -1, angleRad: -Math.PI / 2 },
  { dir: 'left', suffix: 'Left', dx: -1, dy: 0, angleRad: Math.PI },
];

function arcContainsAngle(geom: ThreePointArcGeometry, angleRad: number): boolean {
  const normDeg = (d: number): number => {
    let out = d % 360;
    if (out < 0) out += 360;
    return out;
  };
  const s = normDeg(geom.startAngleDeg);
  const a = normDeg((angleRad * 180) / Math.PI);
  const span = Math.abs(geom.sweepDeg);
  const rel = geom.ccw ? normDeg(a - s) : normDeg(s - a);
  const epsDeg = 2;
  return rel <= span + epsDeg || rel >= 360 - epsDeg;
}

/** Builds a 2D circular cross-section guide for a circle or arc center and radius. */
export function buildCircleCrossSection2D(
  center: { readonly x: number; readonly y: number },
  radius: number,
): SnapCrossSection2D {
  return {
    shape: 'circle',
    centerMm: { x: roundCoordMm(center.x), y: roundCoordMm(center.y) },
    topMm: { x: roundCoordMm(center.x), y: roundCoordMm(center.y + radius) },
    rightMm: { x: roundCoordMm(center.x + radius), y: roundCoordMm(center.y) },
    bottomMm: { x: roundCoordMm(center.x), y: roundCoordMm(center.y - radius) },
    leftMm: { x: roundCoordMm(center.x - radius), y: roundCoordMm(center.y) },
  };
}

/** Builds a 2D cross-section guide for a rotated ellipse. */
export function buildEllipseCrossSection2D(
  center: { readonly x: number; readonly y: number },
  majorRadiusMm: number,
  minorRadiusMm: number,
  angleDeg: number,
): SnapCrossSection2D {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const pt = (dx: number, dy: number) => {
    const lx = dx * majorRadiusMm;
    const ly = dy * minorRadiusMm;
    return {
      x: roundCoordMm(center.x + lx * c - ly * s),
      y: roundCoordMm(center.y + lx * s + ly * c),
    };
  };
  return {
    shape: 'circle',
    centerMm: { x: roundCoordMm(center.x), y: roundCoordMm(center.y) },
    topMm: pt(0, 1),
    rightMm: pt(1, 0),
    bottomMm: pt(0, -1),
    leftMm: pt(-1, 0),
  };
}

/** Collects cardinal 0/90/180/270-degree quadrant snap points for 2D circles, swept arcs, and ellipses. */
export function collectQuadrantCandidates(geom: QuadrantSketchGeom): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (const circle of geom.circles) {
    const cs = buildCircleCrossSection2D(circle.center, circle.radius);
    for (const q of QUADRANT_OFFSETS) {
      candidates.push({
        positionMm: {
          x: roundCoordMm(circle.center.x + q.dx * circle.radius),
          y: roundCoordMm(circle.center.y + q.dy * circle.radius),
        },
        kind: 'quadrant',
        targetId: circle.id,
        quadrant: q.dir,
        label: `Snap · Quadrant (${q.suffix})`,
        crossSection: cs,
      });
    }
  }
  for (const arc of geom.arcs) {
    const cs = buildCircleCrossSection2D(arc.geom.centerMm, arc.geom.radiusMm);
    for (const q of QUADRANT_OFFSETS) {
      if (!arcContainsAngle(arc.geom, q.angleRad)) continue;
      candidates.push({
        positionMm: {
          x: roundCoordMm(arc.geom.centerMm.x + q.dx * arc.geom.radiusMm),
          y: roundCoordMm(arc.geom.centerMm.y + q.dy * arc.geom.radiusMm),
        },
        kind: 'quadrant',
        targetId: arc.id,
        quadrant: q.dir,
        label: `Snap · Quadrant (${q.suffix})`,
        crossSection: cs,
      });
    }
  }
  for (const ellipse of geom.ellipses) {
    const cs = buildEllipseCrossSection2D(
      ellipse.center,
      ellipse.majorRadiusMm,
      ellipse.minorRadiusMm,
      ellipse.angleDeg,
    );
    const ptMap = {
      top: cs.topMm,
      right: cs.rightMm,
      bottom: cs.bottomMm,
      left: cs.leftMm,
    } as const;
    for (const q of QUADRANT_OFFSETS) {
      candidates.push({
        positionMm: ptMap[q.dir],
        kind: 'quadrant',
        targetId: ellipse.id,
        quadrant: q.dir,
        label: `Snap · Quadrant (${q.suffix})`,
        crossSection: cs,
      });
    }
  }
  return candidates;
}
