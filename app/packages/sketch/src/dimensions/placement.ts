import {
  mmToDisplay,
  precisionToDecimals,
  roundToPrecision,
  type NodeId,
  type SketchDimension,
  type SketchDimensionKind,
  type SketchEntity,
  type SketchNode,
  type UnitSettings,
  type Vec2Mm,
} from '@3da/core';
import { computeThreePointArc } from '../geometry/arcMath';
import { projectPointOntoInfiniteLine } from '../geometry/picking';
import { distanceMm, midpointMm, roundCoordMm } from '../geometry/primitives';

export type DimensionLeaderGeometry =
  | {
      readonly kind: 'linear';
      readonly ext1StartMm: Vec2Mm;
      readonly ext1EndMm: Vec2Mm;
      readonly ext2StartMm: Vec2Mm;
      readonly ext2EndMm: Vec2Mm;
      readonly lineStartMm: Vec2Mm;
      readonly lineEndMm: Vec2Mm;
      readonly labelPosMm: Vec2Mm;
    }
  | {
      readonly kind: 'diameter';
      readonly rimAMm: Vec2Mm;
      readonly rimBMm: Vec2Mm;
      readonly leaderEndMm: Vec2Mm;
      readonly labelPosMm: Vec2Mm;
    }
  | {
      readonly kind: 'radius';
      readonly centerMm: Vec2Mm;
      readonly rimMm: Vec2Mm;
      readonly labelPosMm: Vec2Mm;
    }
  | {
      readonly kind: 'arc-angle';
      readonly centerMm: Vec2Mm;
      readonly ray1EndMm: Vec2Mm;
      readonly ray2EndMm: Vec2Mm;
      readonly arcStartMm: Vec2Mm;
      readonly arcEndMm: Vec2Mm;
      readonly arcRadiusMm: number;
      readonly sweepDeg: number;
      readonly ccw: boolean;
      readonly labelPosMm: Vec2Mm;
    }
  | {
      readonly kind: 'origin-coord';
      readonly pointMm: Vec2Mm;
      readonly labelPosMm: Vec2Mm;
    };

const DEFAULT_DIM_OFFSET_MM = 8;

/** Formats a dimension's numeric value according to project display unit & precision (angles stay in degrees). */
export function formatDimensionDisplayValue(
  kind: SketchDimensionKind,
  valueMmOrDeg: number,
  units: UnitSettings,
): string {
  if (kind === 'angle') {
    const rounded = roundToPrecision(valueMmOrDeg, 0.01);
    return `${rounded.toFixed(2)}°`;
  }
  const display = mmToDisplay(valueMmOrDeg, units.displayUnit);
  const rounded = roundToPrecision(display, units.precision);
  return rounded.toFixed(precisionToDecimals(units.precision));
}

/** Formats the full dimension pill label (prefix, formatted value, parentheses if reference). */
export function formatDimensionLabelText(
  kind: SketchDimensionKind,
  valueMmOrDeg: number,
  units: UnitSettings,
  reference: boolean,
): string {
  const num = formatDimensionDisplayValue(kind, valueMmOrDeg, units);
  let core: string;
  switch (kind) {
    case 'diameter':
      core = `Ø ${num}`;
      break;
    case 'radius':
      core = `R ${num}`;
      break;
    case 'angle':
      core = `∠ ${num}`;
      break;
    case 'distance-x':
      core = `X ${num}`;
      break;
    case 'distance-y':
      core = `Y ${num}`;
      break;
    default:
      core = num;
      break;
  }
  return reference ? `(${core})` : core;
}

function getPointPos(entities: Readonly<Record<NodeId, SketchEntity>>, id: NodeId): Vec2Mm | null {
  const e = entities[id];
  return e?.kind === 'point' ? { x: e.xMm, y: e.yMm } : null;
}

function buildLinearGeometry(
  a: Vec2Mm,
  b: Vec2Mm,
  labelOffsetMm: Vec2Mm,
  defaultSign = -1,
): DimensionLeaderGeometry {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) {
    return {
      kind: 'origin-coord',
      pointMm: a,
      labelPosMm: { x: a.x, y: a.y + DEFAULT_DIM_OFFSET_MM },
    };
  }
  // Unit normal pointing left of a->b.
  const nx = -dy / len;
  const ny = dx / len;
  const mid = midpointMm(a, b);
  const signedPerp = (labelOffsetMm.x - mid.x) * nx + (labelOffsetMm.y - mid.y) * ny;
  const offsetDist = Math.abs(signedPerp) >= 1.5 ? signedPerp : defaultSign * DEFAULT_DIM_OFFSET_MM;
  const ox = nx * offsetDist;
  const oy = ny * offsetDist;

  const p2: Vec2Mm = { x: roundCoordMm(a.x + ox), y: roundCoordMm(a.y + oy) };
  const q2: Vec2Mm = { x: roundCoordMm(b.x + ox), y: roundCoordMm(b.y + oy) };
  return {
    kind: 'linear',
    ext1StartMm: a,
    ext1EndMm: p2,
    ext2StartMm: b,
    ext2EndMm: q2,
    lineStartMm: p2,
    lineEndMm: q2,
    labelPosMm: midpointMm(p2, q2),
  };
}

function buildPointToLineGeometry(
  pt: Vec2Mm,
  lineA: Vec2Mm,
  lineB: Vec2Mm,
  labelOffsetMm: Vec2Mm,
): DimensionLeaderGeometry {
  const foot = projectPointOntoInfiniteLine(pt, lineA, lineB);
  const d = distanceMm(pt, foot);
  if (d <= 1e-6) {
    return {
      kind: 'origin-coord',
      pointMm: pt,
      labelPosMm: { x: pt.x + 10, y: pt.y + 8 },
    };
  }
  const mid = midpointMm(pt, foot);
  const useCustom =
    distanceMm(labelOffsetMm, { x: 0, y: 0 }) > 1e-6 && distanceMm(labelOffsetMm, mid) < 200;
  const labelPosMm = useCustom ? labelOffsetMm : mid;
  return {
    kind: 'linear',
    ext1StartMm: pt,
    ext1EndMm: pt,
    ext2StartMm: foot,
    ext2EndMm: foot,
    lineStartMm: pt,
    lineEndMm: foot,
    labelPosMm,
  };
}

function buildCircleDiameterGeometry(
  center: Vec2Mm,
  diameterMm: number,
  labelOffsetMm: Vec2Mm,
): DimensionLeaderGeometry {
  const r = Math.max(diameterMm / 2, 0.5);
  const angle = Math.PI / 4;
  const rimA: Vec2Mm = {
    x: roundCoordMm(center.x - r * Math.cos(angle)),
    y: roundCoordMm(center.y + r * Math.sin(angle)),
  };
  const rimB: Vec2Mm = {
    x: roundCoordMm(center.x + r * Math.cos(angle)),
    y: roundCoordMm(center.y - r * Math.sin(angle)),
  };
  const defaultLabel: Vec2Mm = {
    x: roundCoordMm(rimB.x + 11),
    y: roundCoordMm(rimB.y - 6),
  };
  const isDefaultStep1 =
    Math.abs(labelOffsetMm.x - center.x) < 1e-3 &&
    Math.abs(labelOffsetMm.y - (center.y - r - 6)) < 1e-3;
  const isZero = Math.abs(labelOffsetMm.x) < 1e-6 && Math.abs(labelOffsetMm.y) < 1e-6;
  const labelPosMm = isDefaultStep1 || isZero ? defaultLabel : labelOffsetMm;
  return {
    kind: 'diameter',
    rimAMm: rimA,
    rimBMm: rimB,
    leaderEndMm: labelPosMm,
    labelPosMm,
  };
}

function buildArcDimGeometry(
  kind: 'radius' | 'angle',
  s: Vec2Mm,
  e: Vec2Mm,
  m: Vec2Mm,
  labelOffsetMm: Vec2Mm,
): DimensionLeaderGeometry | null {
  const geom = computeThreePointArc(s, e, m);
  if (geom.isCollinear || geom.radiusMm <= 1e-6) {
    return null;
  }
  const c = geom.centerMm;
  if (kind === 'radius') {
    const dx = m.x - c.x;
    const dy = m.y - c.y;
    const len = Math.hypot(dx, dy) || 1;
    const defaultPos: Vec2Mm = {
      x: roundCoordMm(m.x + (dx / len) * 7),
      y: roundCoordMm(m.y + (dy / len) * 7),
    };
    const isZero = Math.abs(labelOffsetMm.x) < 1e-6 && Math.abs(labelOffsetMm.y) < 1e-6;
    const onMid = isZero || distanceMm(labelOffsetMm, m) < 1.5;
    return {
      kind: 'radius',
      centerMm: c,
      rimMm: m,
      labelPosMm: onMid ? defaultPos : labelOffsetMm,
    };
  }
  const arcR = Math.max(4, Math.min(geom.radiusMm * 0.45, 10));
  const sa = (geom.startAngleDeg * Math.PI) / 180;
  const ea = (geom.endAngleDeg * Math.PI) / 180;
  const arcStartMm: Vec2Mm = {
    x: roundCoordMm(c.x + arcR * Math.cos(sa)),
    y: roundCoordMm(c.y + arcR * Math.sin(sa)),
  };
  const arcEndMm: Vec2Mm = {
    x: roundCoordMm(c.x + arcR * Math.cos(ea)),
    y: roundCoordMm(c.y + arcR * Math.sin(ea)),
  };
  const defaultPos: Vec2Mm = { x: c.x, y: roundCoordMm(c.y - 7) };
  const isZero = Math.abs(labelOffsetMm.x) < 1e-6 && Math.abs(labelOffsetMm.y) < 1e-6;
  const onMid = isZero || distanceMm(labelOffsetMm, m) < 1.5;
  return {
    kind: 'arc-angle',
    centerMm: c,
    ray1EndMm: s,
    ray2EndMm: e,
    arcStartMm,
    arcEndMm,
    arcRadiusMm: arcR,
    sweepDeg: geom.sweepDeg,
    ccw: geom.ccw,
    labelPosMm: onMid ? defaultPos : labelOffsetMm,
  };
}

function computeDistanceGeometry(
  sketch: SketchNode,
  dim: Pick<SketchDimension, 'kind' | 'entityIds' | 'labelOffsetMm'>,
  e0: SketchEntity,
  e1: SketchEntity,
): DimensionLeaderGeometry | null {
  if (e0.kind === 'point' && e1.kind === 'point') {
    const a = getPointPos(sketch.entities, e0.id);
    const b = getPointPos(sketch.entities, e1.id);
    return a && b ? buildLinearGeometry(a, b, dim.labelOffsetMm, 1) : null;
  }
  if (e0.kind === 'line' && e1.kind === 'line') {
    const refLine =
      e1.reference === true && e0.reference !== true
        ? e1
        : e0.reference === true && e1.reference !== true
          ? e0
          : e1;
    const sketchLine = refLine === e1 ? e0 : e1;
    const s1 = getPointPos(sketch.entities, sketchLine.startPointId);
    const s2 = getPointPos(sketch.entities, sketchLine.endPointId);
    const r1 = getPointPos(sketch.entities, refLine.startPointId);
    const r2 = getPointPos(sketch.entities, refLine.endPointId);
    if (!s1 || !s2 || !r1 || !r2) return null;
    return buildPointToLineGeometry(midpointMm(s1, s2), r1, r2, dim.labelOffsetMm);
  }
  const pt = e0.kind === 'point' ? e0 : e1.kind === 'point' ? e1 : null;
  const line = e0.kind === 'line' ? e0 : e1.kind === 'line' ? e1 : null;
  if (pt && line) {
    const p = getPointPos(sketch.entities, pt.id);
    const a = getPointPos(sketch.entities, line.startPointId);
    const b = getPointPos(sketch.entities, line.endPointId);
    return p && a && b ? buildPointToLineGeometry(p, a, b, dim.labelOffsetMm) : null;
  }
  const circle = e0.kind === 'circle' ? e0 : e1.kind === 'circle' ? e1 : null;
  if (pt && circle && pt.id !== circle.centerPointId && circle.diameterMm > 0) {
    const p = getPointPos(sketch.entities, pt.id);
    const c = getPointPos(sketch.entities, circle.centerPointId);
    if (!p || !c) return null;
    const r = circle.diameterMm / 2;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const dist = Math.hypot(dx, dy);
    const rim: Vec2Mm =
      dist > 1e-6
        ? { x: roundCoordMm(c.x + (dx / dist) * r), y: roundCoordMm(c.y + (dy / dist) * r) }
        : { x: roundCoordMm(c.x + r), y: c.y };
    return buildLinearGeometry(p, rim, dim.labelOffsetMm, 1);
  }
  return null;
}

/** Computes pure sketch-space leader lines and label position for any SketchDimension. */
export function computeDimensionGeometry(
  sketch: SketchNode,
  dim: Pick<SketchDimension, 'kind' | 'entityIds' | 'labelOffsetMm'>,
): DimensionLeaderGeometry | null {
  const e0 = dim.entityIds[0] ? sketch.entities[dim.entityIds[0]] : undefined;
  const e1 = dim.entityIds[1] ? sketch.entities[dim.entityIds[1]] : undefined;
  if (!e0) {
    return null;
  }

  if (dim.kind === 'length' && e0.kind === 'line') {
    const a = getPointPos(sketch.entities, e0.startPointId);
    const b = getPointPos(sketch.entities, e0.endPointId);
    return a && b ? buildLinearGeometry(a, b, dim.labelOffsetMm, -1) : null;
  }
  if (dim.kind === 'diameter' && e0.kind === 'circle') {
    const c = getPointPos(sketch.entities, e0.centerPointId);
    return c ? buildCircleDiameterGeometry(c, e0.diameterMm, dim.labelOffsetMm) : null;
  }
  if ((dim.kind === 'radius' || dim.kind === 'angle') && e0.kind === 'arc') {
    const s = getPointPos(sketch.entities, e0.startPointId);
    const e = getPointPos(sketch.entities, e0.endPointId);
    const m = getPointPos(sketch.entities, e0.midPointId);
    return s && e && m ? buildArcDimGeometry(dim.kind, s, e, m, dim.labelOffsetMm) : null;
  }
  if (dim.kind === 'angle' && e0.kind === 'line') {
    const a = getPointPos(sketch.entities, e0.startPointId);
    const b = getPointPos(sketch.entities, e0.endPointId);
    return a && b
      ? {
          kind: 'origin-coord',
          pointMm: midpointMm(a, b),
          labelPosMm: { x: midpointMm(a, b).x, y: midpointMm(a, b).y + 8 },
        }
      : null;
  }
  if (dim.kind === 'distance' && e1) {
    return computeDistanceGeometry(sketch, dim, e0, e1);
  }
  if ((dim.kind === 'distance-x' || dim.kind === 'distance-y') && e0.kind === 'point') {
    const p = getPointPos(sketch.entities, e0.id);
    if (!p) {
      return null;
    }
    const hasCustom = Math.hypot(dim.labelOffsetMm.x, dim.labelOffsetMm.y) > 1e-6;
    const off: Vec2Mm = hasCustom
      ? dim.labelOffsetMm
      : dim.kind === 'distance-x'
        ? { x: 0, y: -10 }
        : { x: 16, y: 0 };
    return {
      kind: 'origin-coord',
      pointMm: p,
      labelPosMm: { x: roundCoordMm(p.x + off.x), y: roundCoordMm(p.y + off.y) },
    };
  }
  return null;
}
