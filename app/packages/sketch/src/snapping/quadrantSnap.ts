import type { SnapResult } from '@3da/core';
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
  readonly suffix: 'Top' | 'Right' | 'Bottom' | 'Left';
  readonly dx: number;
  readonly dy: number;
  readonly angleRad: number;
}[] = [
  { suffix: 'Top', dx: 0, dy: 1, angleRad: Math.PI / 2 },
  { suffix: 'Right', dx: 1, dy: 0, angleRad: 0 },
  { suffix: 'Bottom', dx: 0, dy: -1, angleRad: -Math.PI / 2 },
  { suffix: 'Left', dx: -1, dy: 0, angleRad: Math.PI },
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

/** Collects cardinal 0/90/180/270-degree quadrant snap points for 2D circles, swept arcs, and ellipses. */
export function collectQuadrantCandidates(geom: QuadrantSketchGeom): SnapResult[] {
  const candidates: SnapResult[] = [];
  for (const circle of geom.circles) {
    for (const q of QUADRANT_OFFSETS) {
      candidates.push({
        positionMm: {
          x: roundCoordMm(circle.center.x + q.dx * circle.radius),
          y: roundCoordMm(circle.center.y + q.dy * circle.radius),
        },
        kind: 'quadrant',
        targetId: circle.id,
        label: `Snap · Quadrant (${q.suffix})`,
      });
    }
  }
  for (const arc of geom.arcs) {
    for (const q of QUADRANT_OFFSETS) {
      if (!arcContainsAngle(arc.geom, q.angleRad)) continue;
      candidates.push({
        positionMm: {
          x: roundCoordMm(arc.geom.centerMm.x + q.dx * arc.geom.radiusMm),
          y: roundCoordMm(arc.geom.centerMm.y + q.dy * arc.geom.radiusMm),
        },
        kind: 'quadrant',
        targetId: arc.id,
        label: `Snap · Quadrant (${q.suffix})`,
      });
    }
  }
  for (const ellipse of geom.ellipses) {
    const rad = (ellipse.angleDeg * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    for (const q of QUADRANT_OFFSETS) {
      const lx = q.dx * ellipse.majorRadiusMm;
      const ly = q.dy * ellipse.minorRadiusMm;
      candidates.push({
        positionMm: {
          x: roundCoordMm(ellipse.center.x + lx * c - ly * s),
          y: roundCoordMm(ellipse.center.y + lx * s + ly * c),
        },
        kind: 'quadrant',
        targetId: ellipse.id,
        label: `Snap · Quadrant (${q.suffix})`,
      });
    }
  }
  return candidates;
}
